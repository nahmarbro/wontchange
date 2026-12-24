import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mar = id(1), jaedn = id(2), host = id(3), dj = id(4), fan = id(5), other = id(6), live = id(20), live2 = id(21), track = id(30);
// Small stand-ins for the parts of the live rooms that the radio asks.
const BASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
  create table public.profiles (id uuid primary key, username text, suspended boolean default false);
  create table public.wc70_lives (id uuid primary key, host_id uuid references public.profiles, ended_at timestamptz);
  create table public.wc70_people (live_id uuid, user_id uuid, role text, beat_at timestamptz default now());
  create table public.wc3_tracks (id uuid primary key, title text, artist text, storage_path text);
  create function public.wc82_is_top(u uuid) returns boolean language sql as 'select u = ''${mar}''';
  create function public.wc70_is_owner(u uuid) returns boolean language sql as 'select u in (''${mar}'', ''${jaedn}'')';
  create function public.wc67_blocked(a uuid, b uuid) returns boolean language sql as 'select false';
  create function public.wc61_assert_active() returns void language sql as 'select';
  create function public.wc67_assert_user(u uuid) returns void language sql as 'select';
  create function public.wc70_can_watch(u uuid, l uuid) returns boolean language sql as 'select exists (select 1 from wc70_lives where id = l and ended_at is null) and not exists (select 1 from wc70_people where live_id = l and user_id = u and role = ''removed'')';
  create function public.wc70_can_talk(u uuid, l uuid) returns boolean language sql as 'select wc70_can_watch(u, l)';
  insert into profiles (id, username) values ('${mar}','mar'),('${jaedn}','change'),('${host}','host'),('${dj}','dj'),('${fan}','fan'),('${other}','other');
  insert into wc70_lives values ('${live}','${host}'),('${live2}','${other}');
  insert into wc70_people (live_id, user_id, role) values ('${live}','${host}','stage'),('${live}','${dj}','watching'),('${live}','${fan}','watching'),('${live}','${mar}','watching'),('${live}','${jaedn}','watching'),('${live2}','${other}','stage');
  insert into wc3_tracks values ('${track}','Real title','Real artist','a/b.mp3');
`;
async function open() {
  const db = new PGlite(), sql = await readFile(new URL("../src/lib/radio.sql", import.meta.url), "utf8");
  await db.exec(BASE); await db.exec(sql); await db.exec(sql);
  const as = async (who, text, args = []) => {
    await db.exec("set role authenticated");
    try { await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]); return Object.values((await db.query(text, args)).rows[0] ?? {})[0]; } finally { await db.exec("reset role"); }
  };
  const add = async (who, ref, room = live, source = "youtube") => Object.values((await db.query("select public.wc95_add($1,$2,$3,$4,$5,'','https://i.ytimg.com/x')", [who, room, source, ref, "Song " + ref])).rows[0])[0];
  return { db, as, add, see: (who, room = live) => as(who, "select public.wc95_see($1)", [room]), run: (who, what, song = null) => as(who, "select public.wc95_do($1,$2,$3)", [live, what, song]), set: (who, p) => as(who, "select public.wc95_set($1,$2)", [live, JSON.stringify(p)]), tap: (who, song, kind, on = true) => as(who, "select public.wc95_tap($1,$2,$3)", [song, kind, on]), booth: (who, aux, air) => as(who, "select public.wc95_booth($1,$2,$3)", [live, aux, air]) };
}

test("songs queue by votes, with a limit each, and only the host or DJ runs the radio", async () => {
  const { db, as, add, see, run, set, tap } = await open();
  assert.equal((await see(fan)).on, false);
  await assert.rejects(run(fan, "on"), /host or the DJ/);
  await assert.rejects(add(fan, "a"), /radio is off/);
  await run(host, "on");
  const a = await add(fan, "a"), b = await add(fan, "b"), c = await add(fan, "c");
  assert.equal((await see(fan)).song.id, a);
  await assert.rejects(add(fan, "d"), /already have 2 songs/);
  await assert.rejects(add(dj, "b"), /already on the list/);
  await tap(dj, c, "up");
  assert.deepEqual((await see(dj)).queue.map((q) => [q.id, q.votes, q.voted]), [[c, 1, true], [b, 0, false]]);
  await run(host, "skip", a); await run(host, "skip", a);
  assert.equal((await see(fan)).song.id, c, "pressing skip twice skips one song");
  await set(host, { dj, who: "dj" });
  await run(dj, "pause");
  await assert.rejects(add(fan, "e"), /Only the DJ/);
  await assert.rejects(set(dj, { dj: fan }), /Only the host/);
  await assert.rejects(set(host, { light: "#ffffff" }), /run the app/);
  await assert.rejects(set(host, { volume: 900 }));
  const seen = await see(fan);
  assert.ok(seen.song.paused_at); assert.equal(seen.runs, false); assert.equal(seen.can_add, false);
  await run(dj, "resume"); assert.equal((await see(fan)).song.paused_at, null);
  await assert.rejects(as(fan, "select * from public.wc95_songs"), /permission denied/);
  await assert.rejects(as(fan, "select public.wc95_add($1,$2,'youtube','z','z','',null)", [fan, live]), /permission denied/);
  await assert.rejects(as(fan, "select public.wc95_next($1)", [live]), /permission denied/);
  await db.close();
});

test("half the room can skip, and a library song keeps its real title", async () => {
  const { db, add, see, run, tap, set } = await open();
  await run(host, "on");
  const a = await add(host, "a"); await add(host, track, live, "library");
  await tap(fan, a, "skip"); await tap(dj, a, "skip");
  assert.equal((await see(fan)).song.skips, 2);
  await tap(host, a, "skip");
  const s = (await see(fan)).song;
  assert.equal(s.title, "Real title"); assert.equal(s.ref, "a/b.mp3");
  await set(host, { hidden: true });
  assert.equal((await see(fan)).song.title, null); assert.equal((await see(host)).song.title, "Real title");
  await tap(fan, s.id, "end"); assert.equal((await see(fan)).song.id, s.id, "one phone can't end a song");
  await tap(host, s.id, "end"); assert.equal((await see(fan)).song, null);
  await db.close();
});

test("each booth is separate, the owner can take over, and a host can keep the big radio out", async () => {
  const { db, as, add, see, run, set, booth } = await open();
  await assert.rejects(booth(host, true, null), /run the app/);
  await booth(jaedn, true, null);
  await assert.rejects(run(host, "off"), /has the aux/);
  await set(jaedn, { light: "#7C5CFF" });
  await booth(mar, true, null);
  await assert.rejects(booth(jaedn, true, null), /owner has the aux/);
  await assert.rejects(set(jaedn, { light: "#000000" }), /has the aux/);
  await add(mar, "a"); await booth(mar, null, true);
  const heard = await see(other, live2);
  assert.equal(heard.air, "mar"); assert.equal(heard.song.title, "Song a"); assert.equal(heard.can_add, false); assert.deepEqual(heard.queue, []);
  await as(other, "select public.wc95_set($1,$2)", [live2, JSON.stringify({ air_ok: false })]);
  assert.equal((await see(other, live2)).on, false);
  await as(other, "select public.wc95_set($1,$2)", [live2, JSON.stringify({ air_ok: true })]);
  await db.exec(`update wc70_people set beat_at = now() - interval '2 minutes' where user_id = '${mar}'`);
  assert.equal((await see(other, live2)).air, null, "leaving takes it off the air");
  await run(host, "off"); assert.equal((await see(fan)).on, false);
  await db.close();
});
