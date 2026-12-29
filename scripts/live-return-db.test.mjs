import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const LIVE = "20000000-0000-4000-8000-000000000001", ME = "10000000-0000-4000-8000-000000000001";
const audio = { mid: "0", name: "audio-aaaaaaaaaaaa", kind: "audio" }, camera = { mid: "1", name: "video-bbbbbbbbbbbb", kind: "video" };
const shared = [audio, { mid: "1", name: "phone-cccccccccccc", kind: "video", session: "share", was: { mid: "1", name: "video-bbbbbbbbbbbb" } }, { mid: "1", name: "phone-sound-dddddddddddd", kind: "screen", session: "share" }];

test("a phone's screen stays up when the person sharing comes back to the app", async () => {
  const db = new PGlite();
  const row = async () => (await db.query("select sent, screen from public.wc70_people")).rows[0];
  const put = (sent, at) => db.exec(`update public.wc70_people set sent = '${JSON.stringify(sent)}'::jsonb, share_at = ${at}, session_id = 'old'`);
  const back = () => db.exec(`select public.wc70_set_session('${ME}', '${LIVE}', 'new')`);
  const send = (tracks) => db.exec(`select public.wc70_sent('${ME}', '${LIVE}', 'new', '${JSON.stringify(tracks)}'::jsonb)`);
  const now = "now()", fresh = [{ ...audio, name: "audio-eeeeeeeeeeee" }, { ...camera, name: "video-ffffffffffff" }];
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create function auth.uid() returns uuid language sql as 'select ''${ME}''::uuid';
      create table public.wc70_people (id uuid default gen_random_uuid(), live_id uuid, user_id uuid, role text default 'stage', session_id text, sent jsonb default '[]', got jsonb default '[]', screen boolean default false, copy uuid, copy_strict boolean default false);
      create function public.wc70_can_watch(uuid, uuid) returns boolean language sql as 'select true';
      create function public.wc70_can_talk(uuid, uuid) returns boolean language sql as 'select true';
      create function public.wc86_beat(p_live uuid, p_hearts integer, p_quiet boolean, p_cam_off boolean, p_screen boolean) returns jsonb language sql as
        'update public.wc70_people set screen = p_screen; select jsonb_build_object(''extras'', ''{}''::jsonb, ''stage'', (select jsonb_agg(jsonb_build_object(''id'', id, ''key'', ''k'')) from public.wc70_people))';
      insert into public.wc70_people (live_id, user_id) values ('${LIVE}', '${ME}');`);
    const sql = await readFile(new URL("../src/lib/live-return.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);

    await put(shared, now); await back();
    assert.deepEqual((await row()).sent.map((t) => t.name), ["phone-cccccccccccc", "phone-sound-dddddddddddd"]);
    await send(fresh);
    const sent = (await row()).sent;
    assert.deepEqual(sent.map((t) => t.name), ["audio-eeeeeeeeeeee", "phone-cccccccccccc", "phone-sound-dddddddddddd"]);
    assert.deepEqual(sent[1].was, { mid: "1", name: "video-ffffffffffff" }); // the camera to go back to
    assert.equal(sent[1].session, "share");

    const beat = (await db.query(`select public.wc70_beat('${LIVE}') as r`)).rows[0].r;
    assert.deepEqual(beat.stage[0].parts, { audio: "eeeeeeeeeeee", video: "cccccccccccc", screen: "dddddddddddd" });
    assert.equal((await row()).screen, true);

    await put(shared, "null"); await send(fresh); // stopped: the camera comes back
    await put(shared, "null"); await back();
    assert.deepEqual((await row()).sent, []);
    await put(shared, "now() - interval '20 seconds'"); await back(); // a share that died without a word
    assert.deepEqual((await row()).sent, []);
    await send(fresh);
    assert.deepEqual((await row()).sent, fresh);
    await db.query(`select public.wc70_beat('${LIVE}') as r`);
    assert.equal((await row()).screen, false);
    await put([{ ...audio, session: "voice" }, camera], now); await back(); // the app's own voice line isn't a screen
    assert.deepEqual((await row()).sent, []);
  } finally { await db.close(); }
});
