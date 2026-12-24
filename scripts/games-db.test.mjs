import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const host = id(1), kiko = id(2), noor = id(3), fan = id(4), live = id(20);
const BASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
  create table public.profiles (id uuid primary key, username text, avatar_url text, suspended boolean default false);
  create table public.wc70_lives (id uuid primary key, host_id uuid references public.profiles, ended_at timestamptz);
  create table public.wc70_people (live_id uuid, user_id uuid, role text, beat_at timestamptz default now());
  create table public.wc3_tracks (id uuid primary key default gen_random_uuid(), title text, artist text, storage_path text);
  create table public.wc91_servers (id uuid primary key default gen_random_uuid(), slug text, name text, color text default '#ffd400', status text default 'open', created_at timestamptz default now() - interval '30 days');
  create table public.wc91_channels (id uuid primary key default gen_random_uuid(), server_id uuid);
  create table public.wc91_members (server_id uuid, user_id uuid);
  create table public.wc91_messages (id uuid primary key default gen_random_uuid(), channel_id uuid, user_id uuid, photo_path text, removed boolean default false, created_at timestamptz default now());
  create function public.wc91_banned(u uuid, s uuid) returns boolean language sql as 'select false';
  create function public.wc70_is_owner(u uuid) returns boolean language sql as 'select false';
  create function public.is_staff(u uuid) returns boolean language sql as 'select false';
  create function public.wc67_blocked(a uuid, b uuid) returns boolean language sql as 'select false';
  create function public.wc61_assert_active() returns void language sql as 'select';
  create function public.wc67_assert_user(u uuid) returns void language sql as 'select';
  create function public.wc70_can_watch(u uuid, l uuid) returns boolean language sql as 'select true';
  create function public.wc70_can_talk(u uuid, l uuid) returns boolean language sql as 'select true';
  create function public.wc95_in(u uuid, l uuid) returns boolean language sql as 'select exists (select 1 from wc70_people where live_id = l and user_id = u)';
  insert into profiles (id, username) values ('${host}','host'),('${kiko}','kiko'),('${noor}','noor'),('${fan}','fan');
  insert into wc70_lives values ('${live}','${host}');
  insert into wc70_people (live_id, user_id, role) values ('${live}','${host}','stage'),('${live}','${kiko}','stage'),('${live}','${noor}','stage'),('${live}','${fan}','watching');
  insert into wc3_tracks (title, artist, storage_path) select 'Song ' || n, 'A', 'x/' || n || '.mp3' from generate_series(1, 6) n;
`;
const sql = (name) => readFile(new URL("../src/lib/" + name, import.meta.url), "utf8");
async function open() {
  const db = new PGlite();
  await db.exec(BASE);
  for (const f of ["live-games.sql", "looks-and-drops.sql", "live-games.sql", "looks-and-drops.sql"]) await db.exec(await sql(f));
  const as = async (who, text, args = []) => {
    await db.exec("set role authenticated");
    try { await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]); return Object.values((await db.query(text, args)).rows[0] ?? {})[0]; } finally { await db.exec("reset role"); }
  };
  const one = async (text, args = []) => Object.values((await db.query(text, args)).rows[0] ?? {})[0];
  return { db, as, one, see: async (who, taps = 0) => (await as(who, "select public.wc96_see($1,$2)", [live, taps])), start: (who, kind, a = null, b = null) => as(who, "select public.wc96_start($1,$2,$3,$4)", [live, kind, a, b]), act: (who, what, value = null) => as(who, "select public.wc96_act($1,$2,$3)", [live, what, value]), late: () => db.exec("update wc96_games set ends_at = now() - interval '1 second' where not over"), ask: (who, body) => one("select public.wc96_ask($1,$2,$3)", [who, live, body]) };
}

test("Imposter keeps the secret, and only the most votes catches them", async () => {
  const { db, as, one, see, start, act, late } = await open();
  await assert.rejects(start(fan, "imposter"), /Only the host/);
  await start(host, "imposter");
  await assert.rejects(start(host, "guess"), /Finish the game/);
  const bad = await one("select state->>'imposter' from public.wc96_games"), players = [host, kiko, noor], good = players.filter((p) => p !== bad);
  for (const p of good) assert.ok((await see(p)).game.card.word);
  const theirs = (await see(bad)).game, watcher = (await see(fan)).game;
  assert.deepEqual(theirs.card, { imposter: true }); assert.equal(watcher.card, null);
  for (const g of [theirs, watcher]) { assert.equal("word" in g, false); assert.equal("imposter" in g, false); }
  await late(); assert.equal((await see(fan)).game.phase, "vote");
  await assert.rejects(act(fan, "vote", bad), /somebody else/);
  await assert.rejects(act(bad, "vote", bad), /somebody else/);
  await act(good[0], "vote", bad); await act(good[1], "vote", bad); await act(bad, "vote", good[0]);
  const end = (await see(fan)).game;
  assert.equal(end.phase, "result"); assert.equal(end.caught, true); assert.deepEqual(end.winners.map((w) => w.id).sort(), [...good].sort());
  assert.deepEqual((await as(good[0], "select public.wc96_board()")).me, { streak: 1, best: 1, wins: 1, week: 1, chrome: false });
  await late(); assert.equal((await see(fan)).game, null);
  await assert.rejects(as(fan, "select * from public.wc96_games"), /permission denied/);
  await assert.rejects(as(fan, "select public.wc96_settle($1::uuid[],$1::uuid[])", [`{${fan},${host}}`]), /permission denied/);
  await db.close();
});

test("a tie lets the imposter get away", async () => {
  const { db, one, see, start, act, late } = await open();
  await start(host, "imposter"); await late(); await see(host);
  const bad = await one("select state->>'imposter' from public.wc96_games"), good = [host, kiko, noor].filter((p) => p !== bad);
  await act(good[0], "vote", bad); await act(good[1], "vote", good[0]); await late();
  const g = (await see(host)).game;
  assert.equal(g.caught, false); assert.deepEqual(g.winners.map((w) => w.id), [bad]);
  await db.close();
});

test("the hot seat never gets their own question, and everybody gets a turn", async () => {
  const { db, see, start, act, ask, late } = await open();
  await start(host, "hotseat");
  const seat = (await see(fan)).game.seat.id;
  await ask(seat, "My own?"); assert.equal((await see(fan)).game.ask, null);
  await ask(fan, "Worst fit?"); assert.equal((await see(fan)).game.ask.body, "Worst fit?");
  await act(fan, "real"); await act(seat, "real");
  let g = (await see(fan)).game; assert.equal(g.real, 1); assert.equal(g.mine, "real");
  await act(seat, "next"); assert.equal((await see(fan)).game.ask, null);
  const seats = [seat];
  for (let i = 0; i < 2; i++) { await late(); seats.push((await see(fan)).game.seat.id); }
  assert.equal(new Set(seats).size, 3);
  await late(); g = (await see(fan)).game;
  assert.equal(g.phase, "result"); assert.deepEqual(g.winners.map((w) => w.id), [seat]);
  await db.close();
});

test("guess the song gives one try each, and the first right answer takes the round", async () => {
  const { db, one, see, start, act, late } = await open();
  await start(host, "guess");
  const g = (await see(fan)).game, right = await one("select title from wc3_tracks where id = (select (state->>'track')::uuid from wc96_games)");
  assert.equal(new Set(g.names).size, 4); assert.ok(g.names.includes(right)); assert.equal("answer" in g, false);
  await act(kiko, "guess", g.names.find((n) => n !== right)); await act(kiko, "guess", right);
  assert.equal((await see(fan)).game.phase, "play", "a second try doesn't count");
  await act(fan, "guess", right);
  const shown = (await see(kiko)).game;
  assert.equal(shown.phase, "reveal"); assert.equal(shown.got.id, fan); assert.equal(shown.answer, right); assert.equal(shown.scores[0].n, 1);
  for (let i = 0; i < 9; i++) { await late(); await see(host); }
  const end = (await see(host)).game;
  assert.equal(end.phase, "result"); assert.equal(end.round, 5); assert.deepEqual(end.winners.map((w) => w.id), [fan]);
  await db.close();
});

test("aux battle plays both songs, then the room votes and the two don't", async () => {
  const { db, one, see, start, act, late } = await open(), song = await one("select id from wc3_tracks limit 1");
  await assert.rejects(start(host, "aux", kiko, fan), /up on the live/);
  await start(host, "aux", kiko, noor);
  await assert.rejects(act(fan, "pick", song), /two other people/);
  await act(kiko, "pick", song); assert.equal((await see(fan)).game.phase, "pick");
  await act(noor, "pick", song); assert.equal((await see(fan)).game.phase, "a"); assert.ok((await see(fan)).game.file);
  await act(host, "next", "a1"); await act(host, "next", "a1"); assert.equal((await see(fan)).game.phase, "b", "pressed twice moves once");
  await late(); await see(fan);
  await assert.rejects(act(kiko, "vote", "a"), /You're in this one/);
  await act(fan, "vote", "b"); await late();
  const end = (await see(fan)).game; assert.deepEqual(end.votes, [0, 1]); assert.deepEqual(end.winners.map((w) => w.id), [noor]);
  await db.close();
});

test("the hype meter fills with taps, drains, and goes off when it's full", async () => {
  const { db, as, see } = await open();
  assert.equal((await see(fan, 9)).hype, null);
  await as(host, "select public.wc96_hype_on($1,true)", [live]);
  const first = (await see(fan, 9)).hype.level; assert.ok(first > 10 && first < 40);
  await db.exec("update wc96_hype set at = now() - interval '1 minute'"); assert.equal((await see(fan)).hype.level, 0);
  for (let i = 0; i < 3; i++) await see(kiko, 9999);
  assert.ok((await see(fan)).hype.burst);
  await db.close();
});

test("chrome has to be won, looks stay in their lists, and app colors stay private", async () => {
  const { db, as } = await open(), set = (who, p) => as(who, "select public.wc97_set($1)", [JSON.stringify(p)]);
  await assert.rejects(set(fan, { frame: "chrome" }), /Win 5 games/);
  await assert.rejects(set(fan, { name: "comic" }));
  await assert.rejects(set(fan, { rows: ["pin", "pin", "eras"] }), /order/);
  await db.exec(`insert into wc96_streaks (user_id, week_wins) values ('${fan}', 4); select wc96_settle(array['${fan}']::uuid[], array['${fan}','${host}']::uuid[])`);
  await set(fan, { frame: "chrome", app_color: "#FF5FA2", rows: ["eras", "pin", "highlights"] });
  const [mine] = await as(kiko, "select public.wc97_list()");
  assert.equal(mine.frame, "chrome"); assert.deepEqual(mine.rows, ["eras", "pin", "highlights"]); assert.equal("app_color" in mine, false);
  assert.equal((await as(fan, "select public.wc97_mine()")).app_color, "#ff5fa2");
  await db.close();
});

test("drops stay hidden until yours is in, and it's one a day", async () => {
  const { db, one } = await open(), today = (who) => one("select public.wc98_today($1)", [who]), day = await one("select (now() at time zone 'utc')::date::text"), drop = (who, path) => one("select public.wc98_drop($1,$2,$3)", [who, day, path]);
  await drop(kiko, "k/1.jpg");
  let t = await today(fan); assert.equal(t.count, 1); assert.equal(t.drops, null);
  await drop(fan, "f/1.jpg"); await assert.rejects(drop(fan, "f/2.jpg"), /already dropped/);
  t = await today(fan); assert.deepEqual(t.drops.map((d) => d.username), ["fan", "kiko"]);
  assert.equal(await one("select public.wc98_remove($1,$2)", [fan, t.drops[1].id]), null, "you can't take down somebody else's");
  assert.equal(await one("select public.wc98_remove($1,$2)", [fan, t.drops[0].id]), "f/1.jpg");
  await db.close();
});

test("server battles pair everyone once, and one person can't win alone", async () => {
  const { db, as } = await open();
  await db.exec(`insert into wc91_servers (slug, name) select 's' || n, 'S' || n from generate_series(1, 5) n; insert into wc91_channels (server_id) select id from wc91_servers;
    insert into wc91_messages (channel_id, user_id) select (select c.id from wc91_channels c join wc91_servers s on s.id = c.server_id where s.slug = 's1'), '${fan}' from generate_series(1, 50);`);
  const w = await as(fan, "select public.wc99_week(0)"), again = await as(kiko, "select public.wc99_week(0)"), all = w.battles.flatMap((b) => [b.a, b.b]);
  assert.equal(w.battles.length, 2); assert.equal(new Set(all.map((s) => s.slug)).size, 4);
  assert.deepEqual(w.battles.map((b) => b.a.slug).sort(), again.battles.map((b) => b.a.slug).sort());
  const s1 = all.find((s) => s.slug === "s1"); if (s1) assert.equal(s1.points, 20);
  await db.close();
});
