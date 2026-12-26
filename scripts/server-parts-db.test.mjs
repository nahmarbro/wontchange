import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(1), head = id(2), kid = id(3), out = id(4), foe = id(5);
const BASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
  create table public.profiles (id uuid primary key, username text, display_name text, avatar_url text, suspended boolean default false);
  create table public.reports (reporter_id uuid, profile_id uuid, reason text);
  create table public.wc3_roles (user_id uuid, role text);
  create table public.blocks (a uuid, b uuid);
  create function public.wc82_is_top(u uuid) returns boolean language sql as 'select u = ''${owner}''::uuid';
  create function public.wc70_is_owner(u uuid) returns boolean language sql as 'select false';
  create function public.is_staff(u uuid) returns boolean language sql as 'select false';
  create function public.wc67_blocked(x uuid, y uuid) returns boolean language sql as 'select exists (select 1 from public.blocks where (a = x and b = y) or (a = y and b = x))';
  create function public.wc61_assert_active() returns void language sql as 'select';
  create function public.wc67_assert_user(u uuid) returns void language sql as 'select';
  insert into profiles (id, username) values ('${owner}','owner'),('${head}','head'),('${kid}','kiko'),('${out}','out'),('${foe}','foe');
  insert into wc3_roles values ('${owner}','owner');
`;
const sql = (name) => readFile(new URL("../src/lib/" + name, import.meta.url), "utf8");
async function open() {
  const db = new PGlite();
  await db.exec(BASE);
  await db.exec(await sql("servers.sql"));
  await db.exec(await sql("server-parts.sql"));
  await db.exec(await sql("server-parts.sql"));
  const one = async (text, args = []) => Object.values((await db.query(text, args)).rows[0] ?? {})[0];
  const as = async (who, text, args = []) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]);
    await db.exec("set role authenticated");
    try { return await one(text, args); } finally { await db.exec("reset role"); }
  };
  const sid = await one("select id from public.wc91_servers where slug = 'skate'");
  await db.query("insert into public.wc91_members (server_id, user_id, role) values ($1,$2,'head'),($1,$3,'member'),($1,$4,'member')", [sid, head, kid, foe]);
  const add = (who, name, kind) => one("select public.wc91_channel($1,$2,$3,$4)", [who, sid, name, kind]);
  const part = (name) => one("select id from public.wc91_channels where server_id = $1 and name = $2 and not gone", [sid, name]);
  const say = async (who, name, body, more = {}) => one("select public.wc104_say($1,$2,$3,$4,null,$5::text[],$6::timestamptz)", [who, await part(name), body, more.path ?? null, more.options ?? null, more.when ?? null]);
  const read = async (who, name) => one("select public.wc91_read($1,$2,null)", [who, await part(name)]);
  return { db, one, as, sid, add, part, say, read, room: (who) => as(who, "select public.wc91_open('skate')") };
}
const soon = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString();

test("Members can add 2 parts, unless that's switched off, and only take down their own", async () => {
  const { as, sid, add, part, room, one } = await open();
  await add(kid, "best-spots", "list"); await add(kid, "meets", "plans");
  await assert.rejects(add(kid, "third", "talk"), /2 parts/);
  await assert.rejects(add(foe, "news", "news"), /news/);
  await assert.rejects(add(out, "hey", "talk"), /runs this server/);
  await assert.rejects(add(head, "talk", "talk"), /already/);
  await assert.rejects(as(foe, "select public.wc104_drop($1)", [await part("meets")]), /can't do that/);
  await as(kid, "select public.wc104_drop($1)", [await part("meets")]);
  await add(kid, "meets", "plans");
  await assert.rejects(as(kid, "select public.wc104_let($1, false)", [sid]), /runs this server/);
  await as(head, "select public.wc104_let($1, false)", [sid]);
  await assert.rejects(as(kid, "select public.wc104_drop($1)", [await part("meets")]), /can't do that/);
  assert.equal((await room(kid)).can_add, false); assert.equal((await room(head)).can_add, true);
  await as(head, "select public.wc104_up($1)", [await part("meets")]);
  assert.deepEqual((await room(kid)).channels.map((c) => c.name), ["talk", "spots", "photos", "meets", "best-spots"]);
  for (let n = 5; n < 14; n++) await add(head, `more-${n}`, "talk");
  await assert.rejects(add(head, "too-many", "talk"), /full/);
  assert.equal(await one("select count(*)::int from public.wc91_channels where server_id = $1 and gone", [sid]), 1);
});

test("Each part only takes its own thing", async () => {
  const { say, add, read } = await open();
  for (const [name, kind] of [["songs", "songs"], ["votes", "polls"], ["top", "list"], ["meets", "plans"], ["news", "news"]]) await add(head, name, kind);
  await assert.rejects(say(kid, "photos", "hi"), /photos/);
  await assert.rejects(say(kid, "songs", "hi https://evil.test/spotify.com/"), /Spotify/);
  await say(kid, "songs", "https://open.spotify.com/track/abc");
  await assert.rejects(say(kid, "votes", "Best?", { options: ["a", " "] }), /2 to 4/);
  await assert.rejects(say(kid, "votes", "Best?", { options: ["a", "A"] }), /same/);
  await assert.rejects(say(kid, "votes", "Best?"), /2 to 4/);
  await say(kid, "top", "The bowl"); await assert.rejects(say(foe, "top", "the BOWL"), /already/);
  await assert.rejects(say(kid, "meets", "Session"), /time/);
  await assert.rejects(say(kid, "meets", "Session", { when: soon(-1) }), /time/);
  await assert.rejects(say(kid, "news", "hi"), /mods/); await say(head, "news", "New park is open");
  await assert.rejects(say(out, "talk", "hi"), /Join/);
  assert.equal((await read(kid, "songs")).length, 1);
});

test("Polls count one vote each, lists rank by votes, and plans come in order", async () => {
  const { db, as, say, add, read, one, sid } = await open();
  await add(head, "votes", "polls"); await add(head, "top", "list"); await add(head, "meets", "plans");
  await say(kid, "votes", "Best deck?", { options: ["8.0", "8.25"] });
  const options = async (who) => (await read(who, "votes"))[0].options;
  const [a, b] = await options(kid);
  await as(kid, "select public.wc104_vote($1)", [a.id]); await as(kid, "select public.wc104_vote($1)", [b.id]); await as(foe, "select public.wc104_vote($1)", [b.id]);
  assert.deepEqual((await options(kid)).map((o) => [o.label, o.votes, o.mine]), [["8.0", 0, false], ["8.25", 2, true]]);
  await as(kid, "select public.wc104_vote($1)", [b.id]);
  assert.deepEqual((await options(kid)).map((o) => o.votes), [0, 1]);
  await assert.rejects(as(out, "select public.wc104_vote($1)", [b.id]), /Join/);
  await db.query("insert into public.blocks values ($1,$2)", [foe, kid]);
  await assert.rejects(as(foe, "select public.wc104_vote($1)", [b.id]), /gone/);
  assert.equal((await read(foe, "votes")).length, 0);
  const liked = await say(kid, "top", "The bowl"); await say(kid, "top", "The rail");
  await as(head, "select public.wc91_heart($1, true)", [liked]);
  await say(kid, "meets", "Later", { when: soon(48) }); await say(kid, "meets", "Sooner", { when: soon(24) });
  const home = await one("select public.wc104_home($1,$2)", [head, sid]), top = Object.values(home).find((l) => l.some((m) => m.body === "The bowl"));
  assert.equal(top.find((m) => m.body === "The bowl").hearts, 1);
  assert.equal((await read(head, "meets")).length, 2);
  await db.query("update public.wc91_messages set happens_at = now() - interval '7 hours' where body = 'Sooner'");
  assert.deepEqual((await read(head, "meets")).map((m) => m.body), ["Later"]);
});

test("Only whoever runs it changes the cover, and nothing here can be reached around the app", async () => {
  const { db, one, as, sid, part, add } = await open();
  const cover = (who, path) => one("select public.wc104_cover($1,$2,$3)", [who, sid, path]);
  await assert.rejects(cover(kid, "a.jpg"), /runs this server/);
  assert.equal(await cover(head, "a.jpg"), null); assert.equal(await one("select public.wc91_photo_used('a.jpg')"), true);
  assert.equal(await cover(owner, "b.jpg"), "a.jpg");
  assert.deepEqual(await one("select public.wc104_covers($1)", [out]), { [sid]: "b.jpg" });
  await db.query("insert into public.wc91_bans values ($1,$2)", [sid, out]);
  assert.deepEqual(await one("select public.wc104_covers($1)", [out]), {});
  await assert.rejects(one("select public.wc104_home($1,$2)", [out, sid]), /can't see/);
  await assert.rejects(as(kid, "select public.wc104_cover($1,$2,'c.jpg')", [head, sid]), /permission/);
  await assert.rejects(as(kid, "select public.wc104_say($1,$2,'hi',null,null,null,null)", [head, await part("talk")]), /permission/);
  await assert.rejects(as(kid, "select * from public.wc104_votes"), /permission/);
  await add(head, "extra", "talk"); const gone = await part("extra");
  await as(head, "select public.wc104_drop($1)", [gone]);
  await assert.rejects(one("select public.wc91_read($1,$2,null)", [head, gone]), /can't see/);
  await assert.rejects(one("select public.wc91_say($1,$2,'hi',null,null)", [head, gone]), /can't post/);
});
