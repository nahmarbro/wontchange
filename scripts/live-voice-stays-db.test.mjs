import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const LIVE = "20000000-0000-4000-8000-000000000001", ME = "10000000-0000-4000-8000-000000000001";
const voice = { mid: "snd~0", name: "audio-aaaaaaaaaaaa", kind: "audio", session: "snd" }, camera = { mid: "0", name: "video-bbbbbbbbbbbb", kind: "video" }, next = { mid: "0", name: "video-cccccccccccc", kind: "video" };

test("the app's sound stays when only the page connects again, and goes when it's somebody else's turn", async () => {
  const db = new PGlite();
  const row = async () => (await db.query("select sent, got, session_id, sound_session from public.wc70_people")).rows[0];
  const open = async (session, sound) => (await db.query(`select public.wc108_session('${ME}', '${LIVE}', '${session}', ${sound ? `'${sound}'` : "null"}) as r`)).rows[0].r;
  const send = (session, tracks) => db.exec(`select public.wc70_sent('${ME}', '${LIVE}', '${session}', '${JSON.stringify(tracks)}'::jsonb)`);
  const names = async () => (await row()).sent.map((t) => t.name);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create function auth.uid() returns uuid language sql as 'select ''${ME}''::uuid';
      create table public.wc70_lives (id uuid, voice boolean default false);
      create table public.wc70_people (id uuid default gen_random_uuid(), live_id uuid, user_id uuid, role text default 'stage', session_id text, sent jsonb default '[]', got jsonb default '[]', screen boolean default false, copy uuid, copy_strict boolean default false);
      create function public.wc70_can_watch(uuid, uuid) returns boolean language sql as 'select true';
      create function public.wc70_can_talk(uuid, uuid) returns boolean language sql as 'select true';
      create function public.wc86_beat(uuid, integer, boolean, boolean, boolean) returns jsonb language sql as 'select ''{}''::jsonb';
      insert into public.wc70_lives values ('${LIVE}'); insert into public.wc70_people (live_id, user_id) values ('${LIVE}', '${ME}');`);
    for (const file of ["live-return.sql", "live-voice-stays.sql", "live-voice-stays.sql"]) await db.exec(await readFile(new URL(`../src/lib/${file}`, import.meta.url), "utf8"));

    assert.equal(await open("one", null), false);
    await send("one", [camera]);
    await assert.rejects(db.exec(`select public.wc108_sound('${ME}', '${LIVE}', 'older', 'snd')`)); // the page moved on meanwhile
    await db.exec(`select public.wc108_sound('${ME}', '${LIVE}', 'one', 'snd')`);
    await send("one", [voice, camera]);
    await db.exec(`update public.wc70_people set got = '["1", "snd~4"]'`);

    assert.equal(await open("two", "snd"), true);
    assert.deepEqual(await names(), [voice.name]); // still heard while the camera connects
    assert.deepEqual((await row()).got, ["snd~4"]);
    await send("two", [next]);
    assert.deepEqual(await names(), [voice.name, next.name]);
    const mine = (await db.query(`select public.wc70_session('${ME}', '${LIVE}', true) as r`)).rows[0].r;
    assert.deepEqual(mine, { session: "two", voice: false, sound: "snd" });

    assert.equal(await open("three", "made-up"), false); // not yours: starts clean
    assert.deepEqual(await names(), []);
    assert.equal((await row()).sound_session, null);
    await send("three", [next]);
    assert.deepEqual(await names(), [next.name]);
  } finally { await db.close(); }
});
