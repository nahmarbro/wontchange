import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

// Each test starts a fresh in-memory Postgres instance with only the production
// schema dependencies relevant to the SQL under test.
const readSql = (name) => readFile(new URL("../src/lib/" + name, import.meta.url), "utf8");

test("Notes migration keeps existing rows and permissions", async () => {
  const db = new PGlite();
  const alice = "10000000-0000-4000-8000-000000000001";
  const bob = "10000000-0000-4000-8000-000000000002";

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to authenticated;
      create table public.profiles (id uuid primary key);
    `);
    await db.query("insert into public.profiles values ($1), ($2)", [alice, bob]);
    await db.exec(await readSql("notes-storage.sql"));
    await db.query("insert into public.wc_inbox_notes(user_id, body, audience) values ($1, 'Pre-existing note', 'self')", [alice]);

    const migration = await readSql("notes-music.sql");
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual((await db.query("select body, music_path from public.wc_inbox_notes")).rows, [
      { body: "Pre-existing note", music_path: null },
    ]);

    await db.exec("set role service_role");
    await db.query(`
      insert into public.wc_inbox_notes(user_id, body, audience, music_path)
      values ($1, 'New shared note', 'contacts', $2)
    `, [bob, bob + "/song.m4a"]);
    await assert.rejects(db.query(`
      update public.wc_inbox_notes set expires_at = created_at + interval '23 hours'
      where user_id = $1
    `, [bob]), { code: "23514" });
    await db.exec("reset role");

    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [alice]);
    assert.deepEqual((await db.query("select user_id, music_path from public.wc_inbox_notes")).rows, [
      { user_id: alice, music_path: null },
    ]);
    await assert.rejects(db.query("update public.wc_inbox_notes set music_path = $1", [alice + "/song.m4a"]), { code: "42501" });
    await assert.rejects(db.query(`
      insert into public.wc_inbox_notes(user_id, body, audience, music_path)
      values ($1, 'replacement', 'self', $2)
    `, [alice, alice + "/song.m4a"]), { code: "42501" });
    assert.equal((await db.query("delete from public.wc_inbox_notes where user_id = $1 returning user_id", [bob])).rows.length, 0);
    await db.exec("reset role");

    await db.exec("set role anon");
    await assert.rejects(db.query("select music_path from public.wc_inbox_notes"), { code: "42501" });
    await db.exec("reset role");

    await db.query(`
      update public.wc_inbox_notes set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour'
      where user_id = $1
    `, [bob]);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [bob]);
    assert.equal((await db.query("select music_path from public.wc_inbox_notes")).rows.length, 0);
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});

test("Collections enforce ownership, blocking and visible photos", async () => {
  const db = new PGlite();
  const owner = "10000000-0000-4000-8000-000000000001";
  const other = "10000000-0000-4000-8000-000000000002";
  const photo = "20000000-0000-4000-8000-000000000001";
  const video = "20000000-0000-4000-8000-000000000002";
  const setUser = (id) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
      create table public.profiles (id uuid primary key, suspended boolean not null default false);
      create table public.posts (id uuid primary key, user_id uuid references profiles(id), kind text, media_type text, status text, media_path text);
      create table public.blocks (blocker uuid, blocked uuid);
      grant select on profiles,posts,blocks to authenticated;
      create function public.wc3_are_blocked(p_a uuid, p_b uuid) returns boolean
        language sql stable as 'select exists(select 1 from blocks where (blocker=p_a and blocked=p_b) or (blocker=p_b and blocked=p_a))';
    `);
    await db.query("insert into profiles(id) values ($1),($2)", [owner, other]);
    await db.query("insert into posts values ($1,$2,'post','image','published','img'),($3,$2,'post','video','published','video')",[photo,other,video]);
    await db.exec(await readSql("photo-collections.sql"));
    await db.exec("set role authenticated");
    await setUser(owner);

    const { rows: [collection] } = await db.query("insert into wc_photo_collections(name) values ('Looks') returning id, owner_id");
    assert.equal(collection.owner_id, owner);
    await assert.rejects(db.query("insert into wc_photo_collections(name) values ('looks')"), {code:"23505"});
    await assert.rejects(db.query("insert into wc_photo_collections(name, owner_id) values ('Fake',$1)",[other]), {code:"42501"});
    await db.query("insert into wc_photo_collection_items(collection_id,post_id) values ($1,$2)",[collection.id,photo]);
    await assert.rejects(db.query("insert into wc_photo_collection_items(collection_id,post_id) values ($1,$2)",[collection.id,video]), {code:"42501"});
    assert.equal((await db.query("select * from wc_photo_collection_items")).rows.length,1);

    await setUser(other);
    assert.equal((await db.query("select * from wc_photo_collections")).rows.length,0);
    assert.equal((await db.query("select * from wc_photo_collection_items")).rows.length,0);
    await assert.rejects(db.query("insert into wc_photo_collection_items(collection_id,post_id) values ($1,$2)",[collection.id,photo]), {code:"42501"});
    assert.equal((await db.query("delete from wc_photo_collections where id=$1 returning id",[collection.id])).rows.length,0);

    await db.exec("reset role");
    await db.query("insert into blocks values ($1,$2)",[other,owner]);
    await db.exec("set role authenticated");
    await setUser(owner);
    assert.equal((await db.query("select * from wc_photo_collection_items")).rows.length,0);
    await db.exec("reset role");
    await db.exec("delete from blocks");
    await db.query("update posts set status='removed' where id=$1",[photo]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from wc_photo_collection_items")).rows.length,0);
    await db.query("delete from wc_photo_collections where id=$1",[collection.id]);
    await db.exec("reset role");
    assert.equal((await db.query("select * from wc_photo_collection_items")).rows.length,0);

    await db.exec("set role anon");
    await assert.rejects(db.query("select * from wc_photo_collections"),{code:"42501"});
  } finally {
    await db.close();
  }
});

test("Notes attachments use a private immutable bucket", async () => {
  const db = new PGlite();
  const owner = "10000000-0000-4000-8000-000000000001";
  const other = "10000000-0000-4000-8000-000000000002";
  const name = "20000000-0000-4000-8000-000000000001.gif";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage;
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
      create table profiles(id uuid primary key);
      create table storage.buckets(id text primary key,name text not null,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
      grant usage on schema auth,storage to authenticated,anon,service_role;
      grant select,insert,update,delete on storage.objects to authenticated,anon,service_role;
      alter table storage.objects enable row level security;
    `);
    await db.exec(await readSql("notes-storage.sql"));
    await db.exec(await readSql("notes-photo.sql"));
    const bucket = (await db.query("select public,file_size_limit,allowed_mime_types from storage.buckets where id='note-photos'")).rows[0];
    assert.equal(bucket.public, false);
    assert.equal(Number(bucket.file_size_limit),2097152);
    assert.deepEqual(bucket.allowed_mime_types,["image/jpeg","image/png","image/gif"]);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await db.query("insert into storage.objects values ('note-photos',$1)",[owner + "/" + name]);
    await assert.rejects(db.query("insert into storage.objects values ('note-photos',$1)",[other + "/" + name]),{code:"42501"});
    assert.equal((await db.query("select * from storage.objects")).rows.length,0);
    assert.equal((await db.query("update storage.objects set name = $1 returning name",[owner+"/renamed.gif"])).rows.length,0);
    assert.equal((await db.query("delete from storage.objects returning name")).rows.length,0);
    await db.exec("reset role");
    await db.exec("set role service_role");
    assert.equal((await db.query("select * from storage.objects")).rows.length,1);
    await db.exec("reset role");
    await db.exec("set role anon");
    assert.equal((await db.query("select * from storage.objects")).rows.length,0);
    await assert.rejects(db.query("insert into storage.objects values ('note-photos',$1)",[owner + "/" + name]),{code:"42501"});
  } finally {
    await db.close();
  }
});

test("Carousel publishing is service-only and atomic", async () => {
  const db = new PGlite();
  const owner = "10000000-0000-4000-8000-000000000001";
  const other = "10000000-0000-4000-8000-000000000002";
  const post = { user_id: owner, kind: "post", caption: "Two photos", media_type: "image",
    media_path: owner + "/first.jpg", music_title: "", hashtags: [], status: "published", moderation_note: "" };
  const publish = (row, photos) => db.query("select public.wc_publish_carousel($1::jsonb,$2::text[]) as id", [JSON.stringify(row), photos]);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.posts(
        id uuid primary key default gen_random_uuid(), user_id uuid not null, kind text, caption text, media_path text,
        media_type text, music_path text, music_title text, hashtags text[], status text, moderation_note text, expires_at timestamptz
      );
      create table public.wc62_post_media(
        post_id uuid references public.posts(id), storage_path text unique, position integer,
        primary key(post_id,position)
      );
      grant select,insert,update on public.posts,public.wc62_post_media to authenticated, service_role;
    `);
    await db.exec(await readSql("carousel-publication.sql"));
    await db.exec("set role authenticated");
    await assert.rejects(publish(post,[owner+"/second.jpg"]),{code:"42501"});
    await assert.rejects(db.query("insert into wc62_post_media(storage_path,position) values ('extra',1)"),{code:"42501"});

    await db.exec("reset role; set role service_role");
    await assert.rejects(publish(post,[other+"/second.jpg"]), {code:"P0001"});
    const { rows: [{ id }] } = await publish(post,[owner+"/second.jpg",owner+"/third.jpg"]);
    assert.deepEqual((await db.query("select position from wc62_post_media where post_id=$1 order by position",[id])).rows,[{position:1},{position:2}]);
    await assert.rejects(publish({...post,caption:"Fails atomically"},[owner+"/second.jpg"]),{code:"23505"});
    assert.equal((await db.query("select count(*) from posts where caption='Fails atomically'")).rows[0].count,0);
    const removed = await publish({...post,status:"removed"},[owner+"/removed.jpg"]);
    assert.equal((await db.query("select count(*) from wc62_post_media where post_id=$1",[removed.rows[0].id])).rows[0].count,0);
  } finally {
    await db.close();
  }
});

test("Restrictive pin policy enforces privacy and blocking", async () => {
  const db = new PGlite();
  const owner = "10000000-0000-4000-8000-000000000001";
  const friend = "10000000-0000-4000-8000-000000000002";
  const blocked = "10000000-0000-4000-8000-000000000003";
  const testSql = await readSql("profile-pin-privacy.sql");
  const query = (id) => db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  const visible = async () => (await db.query("select count(*) from profile_pins")).rows[0].count;
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      grant usage on schema auth to anon,authenticated;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
      create table profile_pins(user_id uuid, post_id uuid);
      create table private_pins(user_id uuid);
      create table blocks(blocker uuid, blocked uuid);
      create function wc6_pin_visible(p_user uuid) returns boolean language sql stable security definer as
        'select p_user=auth.uid() or not exists(select 1 from private_pins where user_id=p_user)';
      create function wc3_are_blocked(p_a uuid,p_b uuid) returns boolean language sql stable security definer as
        'select exists(select 1 from blocks where (blocker=p_a and blocked=p_b) or (blocker=p_b and blocked=p_a))';
      grant select on profile_pins to anon,authenticated;
      alter table profile_pins enable row level security;
      create policy old_public_read on profile_pins for select to anon,authenticated using(true);
    `);
    await db.query("insert into profile_pins values($1,gen_random_uuid())",[owner]);
    await db.query("insert into blocks values($1,$2)",[owner,blocked]);
    await db.exec(testSql);
    await db.exec(testSql);
    await db.exec("set role authenticated");
    await query(friend);
    assert.equal(await visible(), 1);
    await query(blocked);
    assert.equal(await visible(),0);
    await db.exec("reset role");
    await db.query("insert into private_pins values($1)",[owner]);

    await db.exec("set role anon");
    await query("");
    assert.equal(await visible(),0);
    await db.exec("reset role; set role authenticated");
    await query(friend);
    assert.equal(await visible(),0);
    await query(owner);
    assert.equal(await visible(),1);
  } finally {
    await db.close();
  }
});

test("Direct calls ring, connect, and only ever involve the two people in the chat", async () => {
  const db = new PGlite();
  const [ann, bo, cy] = ["a", "b", "c"].map((x) => `${x}0000000-0000-4000-8000-000000000001`);
  const [annBo, annCy, group] = ["1", "2", "3"].map((x) => `d${x}000000-0000-4000-8000-000000000001`);
  const [phone, laptop, boPhone] = ["1", "2", "3"].map((x) => `e${x}000000-0000-4000-8000-000000000001`);
  // Runs as a signed-in person, in the browser's own role.
  const as = async (who, ask, role = "authenticated") => {
    const all = await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who}', false); set role ${role}; select to_jsonb(${ask}) as v;`);
    return all.at(-1).rows[0].v;
  };
  const sql = (text) => db.exec(`reset role; ${text}`);
  const one = async (text) => (await sql(`select to_jsonb((${text})) as v`)).at(-1).rows[0].v;
  const call = (who, chat, copy, video = false) => as(who, `public.wc87_call('${chat}', ${video}, '${copy}')`);
  const beat = (who, id, copy) => as(who, `public.wc87_beat('${id}', '${copy}', false, true)`);
  const notes = () => one("select count(*) from public.wc3_messages");
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth, public to anon, authenticated, service_role;
      create table public.profiles (id uuid primary key, username text, avatar_url text, suspended boolean not null default false);
      create table public.wc3_chats (id uuid primary key, kind text not null);
      create table public.wc3_members (chat_id uuid references public.wc3_chats(id), user_id uuid, primary key (chat_id, user_id));
      create table public.wc3_messages (id uuid primary key default gen_random_uuid(), chat_id uuid, sender_id uuid, body text);
      create table public.wc3_blocks (blocker_id uuid, blocked_id uuid);
      create table public.user_follows (follower_id uuid, following_id uuid);
      create table public.wc70_usage (month date primary key, bytes bigint not null default 0);
      create table public.over_limit (yes boolean);
      create function public.wc70_over_limit() returns boolean language sql stable security definer as 'select exists (select 1 from public.over_limit)';
      create function public.wc61_assert_active() returns void language plpgsql security definer as 'begin if exists (select 1 from public.profiles where id = auth.uid() and suspended) then raise exception ''This account is paused''; end if; end';
      create function public.wc67_blocked(p_a uuid, p_b uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))';
      create function public.wc3_mutual(a uuid, b uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.user_follows where follower_id = a and following_id = b) and exists (select 1 from public.user_follows where follower_id = b and following_id = a)';
      insert into public.profiles (id, username) values ('${ann}', 'ann'), ('${bo}', 'bo'), ('${cy}', 'cy');
      insert into public.wc3_chats values ('${annBo}', 'direct'), ('${annCy}', 'direct'), ('${group}', 'group');
      insert into public.wc3_members values ('${annBo}', '${ann}'), ('${annBo}', '${bo}'), ('${annCy}', '${ann}'), ('${annCy}', '${cy}'), ('${group}', '${ann}'), ('${group}', '${bo}');
      insert into public.user_follows values ('${ann}', '${bo}'), ('${bo}', '${ann}'), ('${ann}', '${cy}');
    `);
    const migration = await readSql("calls.sql");
    await db.exec(migration);
    await db.exec(migration);

    // Who can call whom.
    await assert.rejects(call(ann, annCy, phone), /both follow each other/);
    await assert.rejects(call(ann, group, phone), /direct message/);
    await assert.rejects(call(cy, annBo, phone), /direct message/);
    await sql(`insert into public.user_follows values ('${cy}', '${ann}')`);

    // Ringing, and nobody else can see or touch it.
    let id = await call(ann, annBo, phone, true);
    assert.deepEqual(await as(bo, "public.wc87_ringing()"), { id, video: true, peer: { id: ann, username: "ann", avatar_url: null } });
    assert.equal(await as(cy, "public.wc87_ringing()"), null);
    assert.equal(await as(cy, "(select count(*) from public.wc87_calls)"), 0);
    assert.equal(await as(bo, "(select count(*) from public.wc87_calls)"), 1);
    assert.deepEqual(await beat(cy, id, phone), { over: "gone" });
    await assert.rejects(as(cy, `public.wc87_answer('${id}', true, '${phone}')`), /over/);
    await assert.rejects(as(ann, `public.wc87_answer('${id}', true, '${phone}')`), /over/);
    await assert.rejects(as(bo, "(select count(*) from public.wc87_sides)"), /permission denied/);
    await assert.rejects(as(bo, `public.wc87_source('${bo}', '${id}')`), /permission denied/);
    await assert.rejects(as(bo, `public.wc87_end('${id}', 'hungup')`), /permission denied/);
    await assert.rejects(call(cy, annCy, laptop), /another call/);
    await assert.rejects(call(ann, annCy, phone), /already on a call/);

    // No camera or voice moves until they pick up.
    assert.equal(await as(ann, `public.wc87_set_session('${ann}', '${id}', 's1')`, "service_role"), false);
    await as(bo, `public.wc87_answer('${id}', true, '${boPhone}')`);
    await assert.rejects(as(bo, `public.wc87_answer('${id}', true, '${laptop}')`), /somewhere else/);
    assert.deepEqual(await beat(bo, id, laptop), { over: "moved" });
    assert.equal(await as(ann, `public.wc87_set_session('${ann}', '${id}', 's1')`, "service_role"), true);
    assert.equal(await as(ann, `public.wc87_sent('${ann}', '${id}', 'wrong', '[]')`, "service_role"), false);
    assert.equal(await as(ann, `public.wc87_sent('${ann}', '${id}', 's1', '[{"mid":"0","name":"n","kind":"audio"}]')`, "service_role"), true);
    assert.equal((await as(bo, `public.wc87_source('${bo}', '${id}')`, "service_role")).session, "s1");
    assert.equal(await as(cy, `public.wc87_source('${cy}', '${id}')`, "service_role"), null);
    const seen = await beat(bo, id, boPhone);
    assert.equal(seen.status, "active");
    assert.ok(seen.peer.key);
    assert.ok(!JSON.stringify(seen).includes("s1\""));

    // Hanging up from a copy that isn't on the call does nothing.
    await as(ann, `public.wc87_hangup('${id}', '${laptop}')`);
    assert.equal((await beat(ann, id, phone)).status, "active");
    await as(ann, `public.wc87_hangup('${id}', '${phone}')`);
    assert.equal((await beat(bo, id, boPhone)).over, "hungup");
    assert.equal(await as(bo, `public.wc87_source('${bo}', '${id}')`, "service_role"), null);
    assert.equal(await notes(), 0);

    // Declined leaves no note. Cancelled and missed leave one each.
    id = await call(ann, annBo, phone);
    await as(bo, `public.wc87_answer('${id}', false, '${boPhone}')`);
    assert.equal((await beat(ann, id, phone)).over, "declined");
    assert.equal(await notes(), 0);
    id = await call(ann, annBo, phone);
    await as(ann, `public.wc87_hangup('${id}', '${phone}')`);
    assert.equal(await as(bo, "public.wc87_ringing()"), null);
    assert.equal(await notes(), 1);
    id = await call(ann, annBo, phone);
    await sql(`update public.wc87_calls set created_at = now() - interval '46 seconds' where id = '${id}'`);
    assert.equal((await beat(ann, id, phone)).over, "missed");
    assert.equal(await notes(), 2);
    // The caller's phone died while ringing.
    id = await call(ann, annBo, phone);
    await sql(`update public.wc87_sides set beat_at = now() - interval '16 seconds' where call_id = '${id}'`);
    assert.equal(await as(bo, "public.wc87_ringing()"), null);
    assert.equal(await one(`select reason from public.wc87_calls where id = '${id}'`), "missed");
    // Four unanswered in a row is enough. The other person can still call back.
    await sql(`update public.wc87_calls set created_at = now() where answered_at is null`);
    await assert.rejects(call(ann, annBo, phone), /few minutes/);

    // Calling somebody who is already ringing you picks up.
    id = await call(bo, annBo, boPhone);
    assert.equal(await call(ann, annBo, phone), id);
    assert.equal((await beat(bo, id, boPhone)).status, "active");
    // Gone for a minute ends it. Blocking ends it. So does the monthly limit.
    await sql(`update public.wc87_sides set beat_at = now() - interval '61 seconds' where call_id = '${id}' and user_id = '${ann}'`);
    assert.equal((await beat(bo, id, boPhone)).over, "lost");
    id = await call(bo, annBo, boPhone);
    await as(ann, `public.wc87_answer('${id}', true, '${phone}')`);
    await sql(`insert into public.wc3_blocks values ('${ann}', '${bo}')`);
    assert.equal(await as(ann, `public.wc87_live('${ann}', '${id}')`, "service_role"), false);
    assert.equal((await beat(bo, id, boPhone)).over, "stopped");
    await assert.rejects(call(bo, annBo, boPhone), /can't call/);
    await sql("delete from public.wc3_blocks; insert into public.over_limit values (true)");
    await assert.rejects(call(bo, annBo, boPhone), /next month/);
  } finally {
    await db.close();
  }
});

test("The owner can kick and ban anybody, even whoever made the group or the live", async () => {
  const db = new PGlite();
  const [mar, jae, cy, bo] = ["a", "b", "c", "d"].map((x) => `${x}0000000-0000-4000-8000-000000000001`);
  const [group, other, live] = ["1", "2", "3"].map((x) => `e${x}000000-0000-4000-8000-000000000001`);
  const as = async (who, ask, role = "authenticated") => {
    const all = await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who ?? ""}', false); set role ${role}; select to_jsonb(${ask}) as v;`);
    return all.at(-1).rows[0].v;
  };
  const sql = (text) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); ${text}`);
  const one = async (text) => (await sql(`select to_jsonb((${text})) as v`)).at(-1).rows[0].v;
  const remove = (who, user, ban, chat = group) => as(who, `public.wc88_group_remove('${chat}', '${user}', ${ban})::text`);
  const off = (who, target, gone = true) => as(null, `public.wc70_take_off('${who}', '${live}', '${target}', ${gone})`, "service_role");
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth, public to anon, authenticated, service_role;
      create table public.profiles (id uuid primary key, username text, suspended boolean not null default false);
      create table public.wc3_roles (user_id uuid, role text);
      create table public.wc3_chats (id uuid primary key, creator_id uuid not null, kind text not null);
      create table public.wc3_members (chat_id uuid references public.wc3_chats(id), user_id uuid, primary key (chat_id, user_id));
      create table public.wc_group_roles (chat_id uuid, user_id uuid, role text, primary key (chat_id, user_id));
      create table public.wc61_group_invites (id uuid primary key default gen_random_uuid(), chat_id uuid, inviter_id uuid, invitee_id uuid, status text, unique (chat_id, invitee_id));
      create table public.wc70_lives (id uuid primary key, host_id uuid, hearts int default 0, beat_at timestamptz default now(), ended_at timestamptz, end_reason text);
      create table public.wc70_people (id uuid primary key default gen_random_uuid(), live_id uuid, user_id uuid, role text, muted boolean default false, helper boolean default false, benched boolean default false, session_id text, sent jsonb default '[]', got jsonb default '[]', unique (live_id, user_id));
      create table public.wc70_chat (live_id uuid, user_id uuid, body text);
      create function public.wc61_assert_active() returns void language plpgsql security definer as 'begin if exists (select 1 from public.profiles where id = auth.uid() and suspended) then raise exception ''This account is paused''; end if; end';
      create function public.wc82_is_top(p_user uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_roles where user_id = p_user and role = ''owner'')';
      create function public.wc70_is_owner(p_user uuid) returns boolean language sql stable security definer as 'select public.wc82_is_top(p_user) or p_user = ''${jae}''';
      create function public.is_staff(p uuid) returns boolean language sql stable security definer as 'select public.wc70_is_owner(p)';
      create function public.wc72_is_helper(p_user uuid, p_live uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user and helper)';
      insert into public.profiles (id, username) values ('${mar}', 'mar'), ('${jae}', 'jae'), ('${cy}', 'cy'), ('${bo}', 'bo');
      insert into public.wc3_roles values ('${mar}', 'owner');
      insert into public.wc3_chats values ('${group}', '${cy}', 'group'), ('${other}', '${cy}', 'group');
      insert into public.wc3_members values ('${group}', '${cy}'), ('${group}', '${mar}'), ('${group}', '${jae}'), ('${group}', '${bo}'), ('${other}', '${cy}'), ('${other}', '${bo}');
      insert into public.wc_group_roles values ('${group}', '${bo}', 'moderator');
      insert into public.wc61_group_invites (chat_id, inviter_id, invitee_id, status) values ('${group}', '${cy}', '${bo}', 'accepted');
    `);
    await db.exec((await readSql("live.sql")).match(/create or replace function public\.wc70_end\([\s\S]*?end \$\$;/)[0]);
    const migration = await readSql("owner-kick.sql");
    await db.exec(migration);
    await db.exec(migration);

    // Only the owner, and only in a group they're in.
    for (const who of [cy, bo, jae]) {
      assert.equal(await as(who, `public.wc88_group_people('${group}')`), null);
      await assert.rejects(remove(who, mar, true), /Only the owner/);
    }
    assert.equal(await as(mar, `public.wc88_group_people('${other}')`), null);
    await assert.rejects(remove(mar, cy, true, other), /Only the owner/);
    await assert.rejects(remove(mar, mar, false), /yourself/);
    await assert.rejects(as(cy, "(select count(*) from public.wc88_group_bans)"), /permission denied/);
    await assert.rejects(as(mar, `public.wc88_runs_group('${group}')`), /permission denied/);

    // Kicked can come back, but not as a moderator.
    await remove(mar, bo, false);
    assert.equal(await one("select count(*) from public.wc_group_roles"), 0);
    await sql(`insert into public.wc61_group_invites (chat_id, inviter_id, invitee_id, status) values ('${group}', '${cy}', '${bo}', 'pending'); insert into public.wc3_members values ('${group}', '${bo}')`);

    // The creator is banned: the owner runs the group, and there's no way back in until they're unbanned.
    await remove(mar, cy, true);
    assert.equal(await one(`select creator_id from public.wc3_chats where id = '${group}'`), mar);
    assert.equal(await one(`select creator_id from public.wc3_chats where id = '${other}'`), cy);
    const list = await as(mar, `public.wc88_group_people('${group}')`);
    assert.deepEqual(list.people.map((p) => p.username), ["bo", "jae"]);
    assert.deepEqual(list.banned, [{ id: cy, username: "cy" }]);
    await assert.rejects(sql(`insert into public.wc3_members values ('${group}', '${cy}')`), /can't join/);
    await assert.rejects(sql(`insert into public.wc61_group_invites (chat_id, inviter_id, invitee_id, status) values ('${group}', '${mar}', '${cy}', 'pending')`), /banned from this group/);
    await assert.rejects(as(cy, `public.wc88_group_unban('${group}', '${cy}')::text`), /Only the owner/);
    await as(mar, `public.wc88_group_unban('${group}', '${cy}')::text`);
    await sql(`insert into public.wc3_members values ('${group}', '${cy}')`);

    // Lives.
    await sql(`grant all on all tables in schema public to authenticated;
      insert into public.wc70_lives (id, host_id) values ('${live}', '${cy}');
      insert into public.wc70_people (live_id, user_id, role, helper, session_id, sent) values ('${live}', '${cy}', 'stage', false, 's1', '[{"mid":"0"}]'), ('${live}', '${bo}', 'stage', true, 's2', '[]'), ('${live}', '${mar}', 'watching', false, null, '[]'), ('${live}', '${jae}', 'watching', false, null, '[]')`);
    await assert.rejects(off(bo, cy), /host can end/);
    await assert.rejects(off(cy, cy), /host can end/);
    await assert.rejects(off(mar, cy, false), /host can end/);
    await assert.rejects(off(jae, mar), /run the app/);
    assert.deepEqual(await off(mar, cy), { session: "s1", mids: ["0"] });
    // It keeps going, and the host can't end it, run it or start over it.
    await assert.rejects(as(null, `public.wc70_end('${cy}', '${live}')::text`, "service_role"), /removed from your live/);
    await assert.rejects(off(cy, bo), /removed from this live/);
    const asHost = (text) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${cy}', false); ${text}`);
    await assert.rejects(asHost(`update public.wc70_lives set hearts = 9 where id = '${live}'`), /removed from your live/);
    await assert.rejects(asHost(`update public.wc70_people set muted = true where user_id = '${bo}'`), /removed from your live/);
    await sql(`update public.wc70_lives set hearts = 2, beat_at = now() where id = '${live}'`);
    await db.exec(`select set_config('request.jwt.claim.sub', '${bo}', false); update public.wc70_people set muted = true where user_id = '${jae}'; update public.wc70_people set muted = true where user_id = '${bo}'`);
    assert.equal(await one(`select ended_at from public.wc70_lives where id = '${live}'`), null);
    // Once nobody is in it, it can be cleared away. The owner can end it any time.
    await sql(`update public.wc70_lives set beat_at = now() - interval '3 minutes'`);
    await as(null, `public.wc70_end('${cy}', '${live}')::text`, "service_role");
    await sql(`update public.wc70_lives set beat_at = now(), ended_at = null, end_reason = null`);
    await as(null, `public.wc70_end('${mar}', '${live}')::text`, "service_role");
    assert.equal(await one(`select end_reason from public.wc70_lives where id = '${live}'`), "staff");
  } finally {
    await db.close();
  }
});

test("Anybody in a live can see who could come up, and nobody they shouldn't", async () => {
  const db = new PGlite();
  const names = ["host", "ann", "bo", "cy", "kid", "gone", "out"];
  const id = Object.fromEntries(names.map((n, i) => [n, `${i + 1}0000000-0000-4000-8000-000000000001`]));
  const live = "e1000000-0000-4000-8000-000000000001";
  const here = async (who) => {
    const all = await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${id[who]}', false); set role authenticated; select public.wc89_here('${live}') as v;`);
    return all.at(-1).rows[0].v.map((p) => p.username + (p.invited ? "+" : "")).sort();
  };
  const sql = (text) => db.exec(`reset role; ${text}`);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth, public to anon, authenticated, service_role;
      create table public.profiles (id uuid primary key, username text, avatar_url text);
      create table public.blocks (a uuid, b uuid);
      create table public.wc70_lives (id uuid primary key, host_id uuid, ended_at timestamptz, allow_ask boolean default true);
      create table public.wc70_people (live_id uuid, user_id uuid, role text, benched boolean default false, joined_at timestamptz default now(), beat_at timestamptz default now());
      create table public.wc72_invites (live_id uuid, user_id uuid, stage boolean);
      create function public.wc67_blocked(p uuid, q uuid) returns boolean language sql stable as 'select exists (select 1 from public.blocks where (a = p and b = q) or (a = q and b = p))';
      create function public.wc72_ok(p uuid, q uuid) returns boolean language sql stable as 'select not public.wc67_blocked(p, q)';
      create function public.wc72_person(p uuid) returns jsonb language sql stable as 'select jsonb_build_object(''id'', id, ''username'', username, ''avatar_url'', avatar_url) from public.profiles where id = p';
      create function public.wc70_can_watch(p uuid, l uuid) returns boolean language sql stable as 'select not exists (select 1 from public.wc70_people where live_id = l and user_id = p and role = ''removed'')';
      create function public.wc70_can_talk(p uuid, l uuid) returns boolean language sql stable as 'select p <> ''${id.kid}''';
      insert into public.profiles (id, username) values ${names.map((n) => `('${id[n]}', '${n}')`).join(", ")};
      insert into public.wc70_lives (id, host_id) values ('${live}', '${id.host}');
      insert into public.wc70_people (live_id, user_id, role) values ('${live}', '${id.host}', 'stage'), ('${live}', '${id.ann}', 'watching'), ('${live}', '${id.bo}', 'asking'), ('${live}', '${id.cy}', 'watching'), ('${live}', '${id.kid}', 'watching'), ('${live}', '${id.gone}', 'watching'), ('${live}', '${id.out}', 'removed');
      update public.wc70_people set beat_at = now() - interval '1 minute' where user_id = '${id.gone}';
    `);
    const migration = await readSql("bring-up.sql");
    await db.exec(migration);
    await db.exec(migration);
    // Not somebody who left, was removed, or can't go up.
    assert.deepEqual(await here("ann"), ["bo", "cy"]);
    assert.deepEqual(await here("host"), ["ann", "bo", "cy"]);
    assert.deepEqual(await here("out"), []);
    await sql(`insert into public.wc72_invites values ('${live}', '${id.bo}', true); insert into public.blocks values ('${id.ann}', '${id.cy}')`);
    assert.deepEqual(await here("ann"), ["bo+"]);
    // Taken down by the host: only the host can bring them back.
    await sql(`update public.wc70_people set benched = true where user_id = '${id.bo}'`);
    assert.deepEqual(await here("cy"), []);
    assert.deepEqual(await here("host"), ["ann", "bo", "cy"]);
    await sql("update public.wc70_people set benched = false; update public.wc70_lives set allow_ask = false");
    assert.deepEqual(await here("cy"), []);
    assert.deepEqual(await here("host"), ["ann", "bo+", "cy"]);
    await sql("update public.wc70_lives set ended_at = now()");
    assert.deepEqual(await here("host"), []);
  } finally {
    await db.close();
  }
});

test("Circle needs both people, stays private, and invites count once", async () => {
  const db = new PGlite();
  const names = ["ann", "bo", "cy", "newbie", "late"];
  const id = Object.fromEntries(names.map((n, i) => [n, `${i + 1}0000000-0000-4000-8000-000000000001`]));
  const as = async (who, ask, role = "authenticated") => {
    const all = await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${id[who] ?? ""}', false); set role ${role}; select to_jsonb(${ask}) as v;`);
    return all.at(-1).rows[0].v;
  };
  const sql = (text) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); ${text}`);
  const one = async (text) => (await sql(`select to_jsonb((${text})) as v`)).at(-1).rows[0].v;
  const home = (who) => as(who, "public.wc90_home()");
  const pair = (who, other) => as(who, `public.wc90_with('${id[other]}')`);
  const ask = (who, other) => as(who, `public.wc90_ask('${id[other]}')`);
  const reply = (who, other, yes) => as(who, `public.wc90_answer('${id[other]}', ${yes})::text`);
  const follow = (a, b) => sql(`insert into public.user_follows (follower_id, following_id) values ('${id[a]}', '${id[b]}'), ('${id[b]}', '${id[a]}')`);
  const kinds = (who) => one(`select coalesce(jsonb_agg(kind order by kind), '[]') from public.wc61_notifications where recipient_id = '${id[who]}' and read_at is null`);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth, public to anon, authenticated, service_role;
      create table public.profiles (id uuid primary key, username text, display_name text default '', avatar_url text, suspended boolean not null default false, created_at timestamptz not null default now());
      create table public.user_follows (follower_id uuid, following_id uuid, primary key (follower_id, following_id));
      create table public.wc3_blocks (blocker_id uuid, blocked_id uuid);
      create table public.wc3_chats (id uuid primary key, kind text, direct_key text unique);
      create table public.wc3_messages (id uuid primary key default gen_random_uuid(), chat_id uuid, sender_id uuid, created_at timestamptz default now());
      create table public.wc61_notifications (id uuid primary key default gen_random_uuid(), recipient_id uuid, actor_id uuid, kind text constraint wc61_notifications_kind_check check (kind in ('follow')), source_key text unique, created_at timestamptz default now(), read_at timestamptz);
      create function public.wc61_assert_active() returns void language plpgsql security definer as 'begin if auth.uid() is null or exists (select 1 from public.profiles where id = auth.uid() and suspended) then raise exception ''This account is paused''; end if; end';
      create function public.wc67_blocked(p_a uuid, p_b uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))';
      create function public.wc3_mutual(a uuid, b uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.user_follows where follower_id = a and following_id = b) and exists (select 1 from public.user_follows where follower_id = b and following_id = a)';
      insert into public.profiles (id, username, created_at) values ${names.map((n) => `('${id[n]}', '${n}', now() - interval '${n === "newbie" ? 0 : 30} days')`).join(", ")};
    `);
    const migration = await readSql("circle.sql");
    await db.exec(migration);
    await db.exec(migration);

    // Both follow each other first. Then one asks and the other says yes.
    assert.equal((await pair("ann", "bo")).state, "none");
    await assert.rejects(ask("ann", "bo"), /follow each other/);
    await assert.rejects(ask("ann", "ann"), /can't ask/);
    await follow("ann", "bo");
    assert.equal(await ask("ann", "bo"), "sent");
    assert.equal(await ask("ann", "bo"), "sent");
    assert.deepEqual(await kinds("bo"), ["circle_ask"]);
    assert.equal((await pair("ann", "bo")).state, "sent");
    assert.equal((await pair("bo", "ann")).state, "asked");
    // You can't say yes for them.
    await assert.rejects(reply("ann", "bo", true), /not asking/);
    assert.equal((await home("ann")).circle.length, 0);
    await reply("bo", "ann", false);
    assert.equal((await pair("ann", "bo")).state, "can_ask");
    assert.deepEqual(await kinds("ann"), []);
    await ask("ann", "bo");
    assert.equal(await ask("bo", "ann"), "in");
    assert.deepEqual((await home("ann")).circle.map((p) => p.username), ["bo"]);
    assert.deepEqual(await kinds("ann"), ["circle_yes"]);

    // Nobody else can see it.
    assert.equal(JSON.stringify(await pair("cy", "ann")).includes(id.bo), false);
    for (const table of ["wc90_circle", "wc90_codes", "wc90_invited"]) await assert.rejects(as("cy", `(select count(*) from public.${table})`), /permission denied/);
    await assert.rejects(as("cy", `public.wc90_streak('${id.ann}', '${id.bo}')`), /permission denied/);
    await assert.rejects(as("", "public.wc90_home()", "anon"), /permission denied/);

    // A streak needs both people each day, and survives until today is over.
    const chat = "f1000000-0000-4000-8000-000000000001";
    await sql(`insert into public.wc3_chats values ('${chat}', 'direct', '${id.ann}:${id.bo}');
      insert into public.wc3_messages (chat_id, sender_id, created_at) select '${chat}', s, now() - make_interval(days => d) from unnest(array[1, 2, 3, 5]) d, unnest(array['${id.ann}', '${id.bo}']::uuid[]) s;
      insert into public.wc3_messages (chat_id, sender_id) values ('${chat}', '${id.ann}')`);
    assert.equal((await pair("ann", "bo")).streak, 3);
    await sql(`insert into public.wc3_messages (chat_id, sender_id) values ('${chat}', '${id.bo}')`);
    assert.equal((await pair("bo", "ann")).streak, 4);
    await sql("delete from public.wc3_messages where created_at > now() - interval '36 hours'");
    assert.equal((await pair("bo", "ann")).streak, 0);

    // Unfollowing ends it.
    await sql(`delete from public.user_follows where follower_id = '${id.bo}' and following_id = '${id.ann}'`);
    assert.equal((await home("ann")).circle.length, 0);

    // Invites: new accounts only, once, and never your own.
    const code = (await home("ann")).code, other = (await home("cy")).code;
    assert.equal((await as("", `public.wc90_who('${code}')`, "anon")).username, "ann");
    assert.equal(await as("", "public.wc90_who('nope')", "anon"), null);
    assert.equal(await as("late", `public.wc90_claim('${code}')`), null);
    assert.equal(await as("newbie", `public.wc90_claim('${(await home("newbie")).code}')`), null);
    assert.equal((await as("newbie", `public.wc90_claim('${code}')`)).username, "ann");
    assert.equal(await as("newbie", `public.wc90_claim('${other}')`), null);
    assert.equal((await pair("newbie", "ann")).state, "asked");
    assert.deepEqual((await home("ann")).brought.map((p) => p.username), ["newbie"]);
    assert.equal((await pair("cy", "newbie")).by.username, "ann");
    assert.equal((await pair("cy", "ann")).brought, 1);
    assert.ok((await kinds("ann")).includes("joined"));
    await reply("newbie", "ann", true);
    await as("newbie", "public.wc90_hide(true)::text");
    assert.equal((await pair("cy", "newbie")).by, null);

    // Blocked and paused people.
    await sql(`insert into public.wc3_blocks values ('${id.cy}', '${id.ann}')`);
    assert.equal(await pair("cy", "ann"), null);
    await follow("cy", "bo");
    await sql(`update public.profiles set suspended = true where id = '${id.bo}'`);
    await assert.rejects(ask("cy", "bo"), /can't ask/);
    await assert.rejects(home("bo"), /paused/);
  } finally {
    await db.close();
  }
});

test("Servers: who can read, write and run them", async () => {
  const db = new PGlite();
  const names = ["mar", "jae", "cy", "bo", "dee", "out"];
  const id = Object.fromEntries(names.map((n, i) => [n, `${i + 1}0000000-0000-4000-8000-000000000001`]));
  const run = async (who, ask, role) => {
    const all = await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${role === "service_role" ? "" : id[who]}', false); set role ${role}; select to_jsonb(${ask}) as v;`);
    return all.at(-1).rows[0].v;
  };
  const as = (who, ask) => run(who, ask, "authenticated");
  const app = (ask) => run(null, ask, "service_role");
  const sql = (text) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); ${text}`);
  const one = async (text) => (await sql(`select to_jsonb((${text})) as v`)).at(-1).rows[0].v;
  const list = (who) => as(who, "public.wc91_list()");
  const open = (who, slug = "skate") => as(who, `public.wc91_open('${slug}')`);
  const quote = (v) => (v === null ? "null" : `'${v}'`);
  const say = (who, channel, body, path = null, reply = null) => app(`public.wc91_say('${id[who]}', '${channel}', '${body}', ${quote(path)}, ${quote(reply)})`);
  const read = (who, channel, before = null) => app(`public.wc91_read('${id[who]}', '${channel}', ${quote(before)})`);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth, public to anon, authenticated, service_role;
      create table public.profiles (id uuid primary key, username text, display_name text default '', avatar_url text, suspended boolean not null default false);
      create table public.wc3_roles (user_id uuid, role text);
      create table public.wc3_blocks (blocker_id uuid, blocked_id uuid);
      create table public.reports (reporter_id uuid, profile_id uuid, reason text check (char_length(reason) between 1 and 500));
      create function public.wc61_assert_active() returns void language plpgsql security definer as 'begin if auth.uid() is null or exists (select 1 from public.profiles where id = auth.uid() and suspended) then raise exception ''This account is paused''; end if; end';
      create function public.wc67_assert_user(p uuid) returns void language plpgsql security definer as 'begin if not exists (select 1 from public.profiles where id = p and not suspended) then raise exception ''An active profile is required''; end if; end';
      create function public.wc67_blocked(p_a uuid, p_b uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a))';
      create function public.wc82_is_top(p uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_roles where user_id = p and role = ''owner'')';
      create function public.wc70_is_owner(p uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_roles where user_id = p)';
      create function public.is_staff(p uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_roles where user_id = p)';
      insert into public.profiles (id, username) values ${names.map((n) => `('${id[n]}', '${n}')`).join(", ")};
      insert into public.wc3_roles values ('${id.mar}', 'owner'), ('${id.jae}', 'moderator');
    `);
    const migration = await readSql("servers.sql");
    await db.exec(migration);
    await db.exec(migration);

    // The first eight, once each, run by the owner.
    assert.equal((await list("cy")).servers.length, 8);
    assert.equal(await one("select count(*) from public.wc91_channels"), 24);
    assert.equal((await list("mar")).servers.every((s) => s.joined), true);
    for (const table of ["servers", "channels", "members", "bans", "messages", "hearts"]) await assert.rejects(as("cy", `(select count(*) from public.wc91_${table})`), /permission denied/);
    for (const call of [`wc91_say('${id.mar}', '${id.mar}', 'x', null, null)`, `wc91_read('${id.mar}', '${id.mar}', null)`, `wc91_remove('${id.mar}', '${id.mar}')`, `wc91_make('${id.mar}', 'x', '', '', '#ffd400')`, `wc91_rank('${id.mar}', null)`]) await assert.rejects(as("cy", `public.${call}`), /permission denied/);

    // Read first, join, then talk.
    const s = await open("cy");
    const [talk, , photos] = s.channels.map((c) => c.id);
    await assert.rejects(say("cy", talk, "hi"), /Join the server/);
    await as("cy", `public.wc91_join('${s.id}', true)::text`);
    await as("bo", `public.wc91_join('${s.id}', true)::text`);
    const first = await say("cy", talk, "hi");
    await assert.rejects(say("cy", photos, "no photo"), /for photos/);
    await say("cy", photos, "", "p/1.jpg");
    await say("bo", talk, "hey", null, first);
    let seen = await read("dee", talk);
    assert.deepEqual(seen.map((m) => m.body), ["hi", "hey"]);
    assert.equal(seen[1].reply.username, "cy");
    assert.equal(seen[0].can_remove, false);
    assert.equal((await list("cy")).servers.find((x) => x.slug === "skate").fresh, true);
    await as("dee", `public.wc91_heart('${first}', true)::text`);
    assert.equal((await read("cy", talk))[0].hearts, 1);
    assert.equal((await read("cy", talk, seen[1].at)).length, 1);

    // Blocked people don't see each other. Paused ones aren't shown.
    await sql(`insert into public.wc3_blocks values ('${id.dee}', '${id.bo}')`);
    assert.deepEqual((await read("dee", talk)).map((m) => m.body), ["hi"]);
    await sql(`update public.profiles set suspended = true where id = '${id.cy}'`);
    assert.deepEqual((await read("bo", talk)).map((m) => m.body), ["hey"]);
    await assert.rejects(say("cy", talk, "x"), /active profile/);
    await sql(`update public.profiles set suspended = false where id = '${id.cy}'`);

    // Taking messages down.
    await assert.rejects(app(`public.wc91_remove('${id.bo}', '${first}')`), /can't remove/);
    await as("bo", `public.wc91_report('${first}', 'Spam')::text`);
    assert.match(await one("select reason from public.reports"), /^SERVER Skate #talk "hi": Spam$/);
    await app(`public.wc91_remove('${id.jae}', '${first}')`);
    assert.equal(await one(`select body from public.wc91_messages where id = '${first}'`), "hi");
    assert.deepEqual((await read("cy", talk)).map((m) => [m.body, m.reply?.body]), [["hey", ""]]);

    // Members ask, staff answer.
    const make = (who, name) => app(`public.wc91_make('${id[who]}', '${name}', '', '', '#ffd400')`);
    assert.equal(await make("jae", "Chess Club"), "chess-club");
    await assert.rejects(make("jae", "chess club"), /already a server/);
    assert.equal(await make("cy", "Cars"), null);
    await assert.rejects(make("cy", "Trucks"), /already asked/);
    assert.equal(await open("cy", "cars"), null);
    assert.equal((await list("bo")).asked.length, 0);
    const cars = (await list("jae")).asked[0].id;
    await assert.rejects(as("bo", `public.wc91_decide('${cars}', true)::text`), /Only staff/);
    await assert.rejects(as("cy", `public.wc91_decide('${cars}', true)::text`), /Only staff/);
    await as("jae", `public.wc91_decide('${cars}', true)::text`);
    assert.equal((await open("cy", "cars")).rank, 3);

    // Cy runs Cars. Mods come from Cy, and nobody acts on somebody at their level or above.
    const act = (who, user, what) => as(who, `public.wc91_act('${cars}', '${id[user]}', '${what}')::text`);
    for (const who of ["bo", "dee"]) await as(who, `public.wc91_join('${cars}', true)::text`);
    await assert.rejects(act("bo", "dee", "kick"), /can't do that/);
    await act("cy", "bo", "mod");
    await assert.rejects(act("bo", "dee", "mod"), /can't do that/);
    await assert.rejects(act("bo", "cy", "kick"), /can't do that/);
    for (const boss of ["mar", "jae"]) await assert.rejects(act("cy", boss, "ban"), /can't do that/);
    await assert.rejects(act("jae", "mar", "ban"), /can't do that/);
    const garage = (await open("cy", "cars")).channels[0].id;
    await act("bo", "dee", "mute");
    await assert.rejects(say("dee", garage, "x"), /muted/);
    await assert.rejects(as("dee", `public.wc91_join('${cars}', false)::text`), /mute is over/);
    await act("bo", "dee", "unmute");
    await say("dee", garage, "spam");
    await act("bo", "dee", "ban");
    assert.equal(await open("dee", "cars"), null);
    assert.equal((await list("dee")).servers.some((x) => x.slug === "cars"), false);
    await assert.rejects(read("dee", garage), /can't see/);
    await assert.rejects(as("dee", `public.wc91_join('${cars}', true)::text`), /can't join/);
    assert.equal((await read("cy", garage)).length, 0);
    assert.equal((await open("bo", "cars")).banned.length, 1);
    await act("bo", "dee", "unban");
    assert.equal((await open("dee", "cars")).rank, 0);

    // The owner can take out whoever made it, and then runs it.
    await assert.rejects(as("cy", `public.wc91_join('${cars}', false)::text`), /You run this/);
    await act("mar", "cy", "ban");
    assert.equal((await open("bo", "cars")).people[0].username, "mar");
    assert.equal(await open("cy", "cars"), null);

    // Changing and closing.
    await assert.rejects(app(`public.wc91_edit('${id.bo}', '${cars}', 'Mine', '', '', '#ffd400')`), /Only whoever runs/);
    await app(`public.wc91_channel('${id.mar}', '${cars}', 'builds', 'photos')`);
    await assert.rejects(app(`public.wc91_channel('${id.mar}', '${cars}', 'builds', 'photos')`), /already a channel/);
    await assert.rejects(as("bo", `public.wc91_close('${cars}')::text`), /Only staff/);
    await as("jae", `public.wc91_close('${cars}')::text`);
    assert.equal(await open("mar", "cars"), null);

    // Not too fast.
    for (let i = 0; i < 14; i++) await say("bo", talk, `m${i}`);
    await assert.rejects(say("bo", talk, "one more"), /going fast/);
  } finally {
    await db.close();
  }
});

test("Backstage: staff only, everything written down, and nobody acts on somebody above them", async () => {
  const db = new PGlite();
  const names = ["mar", "jae", "mir", "yut", "bo", "cy"];
  const id = Object.fromEntries(names.map((n, i) => [n, `${i + 1}0000000-0000-4000-8000-000000000001`]));
  const post = (n) => `a${n}000000-0000-4000-8000-000000000001`, live = "b1000000-0000-4000-8000-000000000001", report = "c1000000-0000-4000-8000-000000000001";
  const run = async (who, ask, role) => {
    const all = await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${role === "service_role" ? "" : id[who]}', false); set role ${role}; select to_jsonb(${ask}) as v;`);
    return all.at(-1).rows[0].v;
  };
  const as = (who, ask) => run(who, ask, "authenticated");
  const app = (ask) => run(null, ask, "service_role");
  const sql = (text) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); ${text}`);
  const one = async (text) => (await sql(`select to_jsonb((${text})) as v`)).at(-1).rows[0].v;
  const board = (who) => as(who, "public.wc92_board()");
  const lately = async (n = 1) => (await board("mar")).log.slice(0, n).map((l) => [l.by, l.action, l.about, l.detail]);
  const did = (who, action, what) => app(`public.wc92_did('${id[who]}', '${action}', '${what}')::text`);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth, public to anon, authenticated, service_role;
      create table public.profiles (id uuid primary key, username text, display_name text default '', avatar_url text, suspended boolean not null default false, music_title text default '');
      create table public.wc3_roles (user_id uuid, role text);
      create table public.user_roles (user_id uuid, role text);
      create table public.wc3_blocks (blocker_id uuid, blocked_id uuid);
      create table public.wc3_audit (id uuid primary key default gen_random_uuid(), actor_id uuid, action text, target_id text, reason text, created_at timestamptz default now());
      create table public.reports (id uuid primary key default gen_random_uuid(), reporter_id uuid, post_id uuid, profile_id uuid, reason text, resolved boolean default false);
      create table public.moderation_flags (id uuid primary key, user_id uuid, reason text);
      create table public.posts (id uuid primary key, user_id uuid, caption text default '', status text default 'published', kind text default 'post', expires_at timestamptz, audience text default 'public');
      create table public.wc70_lives (id uuid primary key, host_id uuid, title text, ended_at timestamptz, end_reason text);
      create table public.wc61_notifications (id uuid primary key default gen_random_uuid(), recipient_id uuid, actor_id uuid, kind text, post_id uuid, source_key text unique);
      create function public.wc61_assert_active() returns void language plpgsql security definer as 'begin if auth.uid() is null or exists (select 1 from public.profiles where id = auth.uid() and suspended) then raise exception ''This account is paused''; end if; end';
      create function public.wc67_assert_user(p uuid) returns void language plpgsql security definer as 'begin if not exists (select 1 from public.profiles where id = p and not suspended) then raise exception ''An active profile is required''; end if; end';
      create function public.wc67_blocked(p_a uuid, p_b uuid) returns boolean language sql stable security definer as 'select false';
      create function public.wc82_is_top(p uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.wc3_roles where user_id = p and role = ''owner'')';
      create function public.wc70_is_owner(p uuid) returns boolean language sql stable security definer as 'select public.wc82_is_top(p) or p = ''${id.jae}''';
      create function public.is_staff(p uuid) returns boolean language sql stable security definer as 'select exists (select 1 from public.user_roles where user_id = p)';
      insert into public.profiles (id, username) values ${names.map((n) => `('${id[n]}', '${n}')`).join(", ")};
      insert into public.wc3_roles values ('${id.mar}', 'owner');
      insert into public.user_roles values ('${id.mar}', 'admin'), ('${id.jae}', 'admin'), ('${id.mir}', 'moderator'), ('${id.yut}', 'moderator');
      insert into public.posts (id, user_id, caption) values ('${post(1)}', '${id.bo}', 'one'), ('${post(2)}', '${id.bo}', 'two'), ('${post(3)}', '${id.mir}', 'three'), ('${post(4)}', '${id.cy}', 'four');
      insert into public.reports (id, reporter_id, post_id, reason) values ('${report}', '${id.cy}', '${post(1)}', 'spam');
      insert into public.wc70_lives values ('${live}', '${id.bo}', 'hang');
      insert into public.wc3_audit (actor_id, action, target_id, reason) values ('${id.mar}', 'request_account_delete', 'somebody', 'old one');
    `);
    await db.exec(await readSql("servers.sql"));
    const migration = await readSql("backstage.sql");
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(await lately(9), [["mar", "request_account_delete", null, "old one"]]);

    // Staff only.
    assert.equal(await board("bo"), null);
    assert.equal((await board("mir")).rank, 3);
    for (const table of ["log", "claims", "spotlight"]) await assert.rejects(as("mir", `(select count(*) from public.wc92_${table})`), /permission denied/);
    for (const call of [`wc92_did('${id.mir}', 'suspend', '${id.bo}')`, `wc92_add('${id.mir}', 'x', null, '')`, `wc92_may_act('${id.mir}', '${id.bo}')`]) await assert.rejects(as("mir", `public.${call}`), /permission denied/);
    await assert.rejects(as("bo", `public.wc92_claim('post', '${post(1)}', true)::text`), /Staff only/);
    await assert.rejects(as("bo", `public.wc92_pick('${post(4)}')::text`), /Staff only/);

    // Only people below you.
    const may = (a, b) => app(`public.wc92_may_act('${id[a]}', '${id[b]}')`);
    assert.deepEqual([await may("mir", "bo"), await may("mir", "yut"), await may("mir", "mar"), await may("jae", "mir"), await may("jae", "mar"), await may("mar", "jae"), await may("bo", "cy")], [true, false, false, true, false, true, false]);

    // One person per thing, until it's done.
    const claim = (who, on = true) => as(who, `public.wc92_claim('report', '${report}', ${on})::text`);
    await claim("mir");
    await assert.rejects(claim("yut"), /@mir already has this/);
    await claim("yut", false);
    assert.equal((await board("yut")).claims[0].username, "mir");
    assert.deepEqual((await board("yut")).reports, { [report]: "bo" });
    await did("mir", "resolve_report", report);
    assert.equal((await board("yut")).claims.length, 0);
    assert.deepEqual(await lately(), [["mir", "resolve_report", "bo", "spam"]]);
    await claim("yut");
    await sql("update public.wc92_claims set created_at = now() - interval '3 hours'");
    await claim("mir");

    // Servers log themselves, once each.
    const skate = await one("select id from public.wc91_servers where slug = 'skate'"), talk = await one(`select id from public.wc91_channels where server_id = '${skate}' and name = 'talk'`);
    const act = (who, user, what) => as(who, `public.wc91_act('${skate}', '${id[user]}', '${what}')::text`);
    await as("bo", `public.wc91_join('${skate}', true)::text`);
    const said = await app(`public.wc91_say('${id.bo}', '${talk}', 'rude', null, null)`);
    const own = await app(`public.wc91_say('${id.bo}', '${talk}', 'oops', null, null)`);
    await app(`public.wc91_remove('${id.bo}', '${own}')`);
    await app(`public.wc91_remove('${id.mir}', '${said}')`);
    await act("mir", "bo", "mute");
    await act("mir", "bo", "ban");
    assert.deepEqual((await lately(3)).map((l) => l[1]).sort(), ["server_ban", "server_mute", "server_remove"]);
    await act("mir", "bo", "unban");
    await as("bo", `public.wc91_join('${skate}', true)::text`);
    await as("bo", `public.wc91_join('${skate}', false)::text`);
    assert.deepEqual(await lately(), [["mir", "server_unban", "bo", "Skate"]]);
    await app(`public.wc91_make('${id.bo}', 'Cars', '', '', '#ffd400')`);
    const cars = (await board("yut")).servers[0].id;
    await as("yut", `public.wc92_claim('server', '${cars}', true)::text`);
    await as("yut", `public.wc91_decide('${cars}', true)::text`);
    assert.deepEqual(await lately(), [["yut", "server_open", "bo", "Cars"]]);
    await app(`public.wc91_make('${id.cy}', 'Boats', '', '', '#ffd400')`);
    await as("yut", `public.wc91_decide('${(await board("yut")).servers[0].id}', false)::text`);
    assert.deepEqual(await lately(), [["yut", "server_no", "cy", "Boats"]]);

    // Lives: only when it's somebody else's.
    await app(`public.wc70_end('${id.yut}', '${live}')::text`);
    assert.deepEqual(await lately(), [["yut", "end_live", "bo", "hang"]]);
    await app(`public.wc70_end('${id.cy}', '${live}')::text`);
    assert.equal((await lately())[0][1], "end_live");

    // The spotlight.
    const pick = (who, what) => as(who, `public.wc92_pick(${what ? `'${what}'` : "null"})::text`);
    await assert.rejects(pick("mir", post(3)), /somebody else/);
    await pick("mir", post(1));
    assert.equal(await app("public.wc92_now()"), post(1));
    assert.equal(await one("select count(*) from public.wc61_notifications where kind = 'spotlight'"), 1);
    await assert.rejects(pick("yut", post(2)), /picked this week/);
    await pick("yut", post(4));
    assert.equal(await app("public.wc92_now()"), post(4));
    await sql(`update public.profiles set suspended = true where id = '${id.cy}'`);
    assert.equal(await app("public.wc92_now()"), null);
    await sql(`update public.profiles set suspended = false where id = '${id.cy}'`);
    await pick("mir", null);
    assert.equal(await app("public.wc92_now()"), null);

    // Mod of the week: answers only, last week only, never the owner.
    assert.equal(await as("bo", "public.wc92_crown()"), null);
    await sql(`insert into public.wc92_log (actor_id, action, about_id, created_at) select a, k, '${id.bo}', now() - interval '7 days' from (values ('${id.mar}'::uuid, 'approve_post', 9), ('${id.yut}'::uuid, 'approve_post', 3), ('${id.mir}'::uuid, 'suspend', 8), ('${id.mir}'::uuid, 'resolve_flag', 2)) v (a, k, n), generate_series(1, n)`);
    assert.deepEqual(await as("bo", "public.wc92_crown()"), { id: id.yut, username: "yut", n: 3 });
    assert.deepEqual((await board("mar")).week.map((w) => [w.username, w.n]), [["yut", 2], ["mir", 1]]);
  } finally {
    await db.close();
  }
});

test("Anybody can apply for verification, and only staff can answer", async () => {
  const db = new PGlite();
  const mar = "10000000-0000-4000-8000-000000000001", bo = "10000000-0000-4000-8000-000000000002", yut = "10000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      create table public.profiles (id uuid primary key, username text, verified boolean not null default false, suspended boolean not null default false);
      create table public.said (action text, about uuid);
      create function public.wc61_assert_active() returns void language sql as 'select';
      create function public.wc92_rank(u uuid) returns int language sql as $$ select case when u in ('${mar}', '${yut}') then 3 else 0 end $$;
      create function public.wc92_add(a uuid, b text, c uuid, d text) returns void language sql as 'insert into public.said values (b, c)';
      insert into public.profiles (id, username) values ('${mar}', 'mar'), ('${bo}', 'bo'), ('${yut}', 'yut');
      grant usage on schema public, auth to anon, authenticated;
    `);
    await db.exec(await readSql("verify-apply.sql"));
    const as = async (role, who, sql) => {
      await db.exec(`select set_config('request.jwt.claim.sub', '${who}', false); set role ${role}`);
      try { return (await db.query(`select ${sql} as r`)).rows[0].r; } finally { await db.exec("reset role"); }
    };
    const why = "I post fits every single day and help new people out.";
    const apply = (more = {}) => as("anon", "", `public.wc94_apply('${JSON.stringify({ username: " @BO ", standing: "creator", reason: why, link: "", ...more })}'::jsonb)`);
    await assert.rejects(apply({ username: "nobody" }), /No Wontchange account/);
    await assert.rejects(apply({ reason: "please" }), /little more/);
    await assert.rejects(apply({ standing: "owner" }), /describes you/);
    await assert.rejects(apply({ link: "javascript:alert(1)" }), /link/);
    const code = await apply({ link: "https://a.co/bo" });
    assert.equal((await as("anon", "", `public.wc94_status('${code}')`)).state, "waiting");
    await assert.rejects(as("anon", "", "(select count(*) from public.wc94_applications)"), /permission denied/);
    await assert.rejects(as("anon", "", "public.wc94_queue()"), /permission denied/);
    assert.equal(await as("authenticated", bo, "public.wc94_queue()"), null);
    const [first] = await as("authenticated", mar, "public.wc94_queue()");
    assert.equal(first.token, undefined);
    const answer = (who, id, yes, note = "") => as("authenticated", who, `public.wc94_answer('${id}', ${yes}, '${note}')::text`);
    await assert.rejects(answer(bo, first.id, true), /Staff only/);
    await answer(mar, first.id, false, "Post more first");
    assert.equal((await as("anon", "", `public.wc94_status('${code}')`)).note, "Post more first");
    await assert.rejects(answer(mar, first.id, true), /already answered/);
    const again = await apply(); await apply(); await apply();
    await assert.rejects(apply(), /waiting for an answer/);
    await answer(yut, (await as("authenticated", mar, "public.wc94_queue()"))[0].id, true);
    assert.equal((await as("anon", "", `public.wc94_status('${again}')`)).state, "approved");
    assert.deepEqual(await as("authenticated", mar, "public.wc94_queue()"), []);
    await assert.rejects(apply(), /already verified/);
    await apply({ username: "yut" });
    await assert.rejects(answer(yut, (await as("authenticated", mar, "public.wc94_queue()"))[0].id, true), /Somebody else/);
    assert.deepEqual((await db.query("select action from public.said")).rows.map((r) => r.action), ["verify_no", "verify"]);
  } finally {
    await db.close();
  }
});
