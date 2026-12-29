import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`, LIVE = "20000000-0000-4000-8000-000000000001";

test("soundboard: only people who may play a sound can, and only people in the live hear it", async () => {
  const db = new PGlite();
  const play = (who, sound = "'horn'") => db.exec(`select public.wc107_sound('${id(who)}', '${LIVE}', ${sound}, null, 0.6)`);
  const rest = () => db.exec("update public.wc70_people set sound_at = null");
  const sent = async () => (await db.query("select payload, topic, private from realtime.sent")).rows;
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema realtime;
      create function auth.uid() returns uuid language sql stable as 'select ''${id(3)}''::uuid';
      create table realtime.messages (extension text, topic text);
      create table realtime.sent (payload jsonb, topic text, private boolean);
      create function realtime.topic() returns text language sql stable as 'select ''live-sound-${LIVE}''::text';
      create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as 'insert into realtime.sent values ($1, $3, $4)';
      create table public.wc70_lives (id uuid, host_id uuid, allow_sounds boolean default true, ended_at timestamptz);
      create table public.wc70_people (id uuid default gen_random_uuid(), live_id uuid, user_id uuid, role text, muted boolean default false);
      create function public.wc67_assert_user(uuid) returns void language sql as 'select';
      create function public.wc70_is_owner(uuid) returns boolean language sql as 'select false';
      create function public.wc70_can_talk(uuid, uuid) returns boolean language sql as 'select true';
      create function public.wc70_can_watch(p uuid, l uuid) returns boolean language sql as 'select $1 <> ''${id(9)}''::uuid and $2 = ''${LIVE}''::uuid';
      insert into public.wc70_lives values ('${LIVE}', '${id(1)}');
      insert into public.wc70_people (live_id, user_id, role) values ('${LIVE}', '${id(1)}', 'stage'), ('${LIVE}', '${id(2)}', 'stage'), ('${LIVE}', '${id(3)}', 'watching');`);
    const sql = await readFile(new URL("../src/lib/live-soundboard.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);

    await play(2);
    const [first] = await sent();
    assert.equal(first.topic, `live-sound-${LIVE}`);
    assert.equal(first.private, true);
    assert.equal(first.payload.by, id(2)); assert.equal(first.payload.sound, "horn");
    await assert.rejects(play(2), /One sound at a time/);
    await play(2, "null"); // stopping is always fine
    await assert.rejects(play(3), /up on the panel/);
    await assert.rejects(play(7), /up on the panel/);
    await rest(); await db.exec("update public.wc70_lives set allow_sounds = false");
    await assert.rejects(play(2), /turned the soundboard off/);
    await play(1); // the host still can
    await rest(); await db.exec("update public.wc70_lives set allow_sounds = true"); await db.exec("update public.wc70_people set muted = true");
    await assert.rejects(play(2), /muted you/);
    await db.exec("update public.wc70_lives set ended_at = now()");
    await assert.rejects(play(1), /over/);

    const hears = async (topic) => (await db.query(`select public.wc107_may_hear('${topic}') as r`)).rows[0].r;
    assert.equal(await hears(`live-sound-${LIVE}`), true);
    assert.equal(await hears("live-sound-20000000-0000-4000-8000-000000000002"), false);
    assert.equal(await hears("live-sound-nope"), false);
    const rules = (await db.query("select cmd from pg_policies where schemaname = 'realtime' and tablename = 'messages'")).rows;
    assert.deepEqual(rules.map((r) => r.cmd), ["SELECT"]); // nobody can write to it
  } finally { await db.close(); }
});
