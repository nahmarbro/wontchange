import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("live alerts: iPhones and browsers, and the owner's public lives reach everybody", async () => {
  const db = new PGlite();
  // 1 owner, 2 host, 3 follows both (browser), 4 follows both (iPhone only), 5 follows nobody (iPhone), 6 blocked, 7 alerts for lives off, 8 no device
  const live = async (host, isPublic = true) => {
    await db.exec("delete from net.sent");
    await db.exec(`insert into public.wc70_lives (host_id, title, is_public) values ('${id(host)}', 'late night', ${isPublic})`);
    const { rows } = await db.query("select body from net.sent");
    return { calls: rows.map((r) => r.body), to: rows.flatMap((r) => r.body.recipients).map((r) => Number(r.slice(-12))).sort((a, b) => a - b) };
  };
  const later = (time) => db.exec(`update public.wc61_notifications set created_at = created_at - interval '${time}'`);
  const noted = async () => Number((await db.query("select count(*)::int as n from public.wc61_notifications")).rows[0].n);
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema extensions; create schema vault; create schema net;
      create table vault.decrypted_secrets (name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('wc65_push_secret', 's');
      create table net.sent (body jsonb);
      create function net.http_post(url text, headers jsonb, body jsonb) returns void language sql as 'insert into net.sent values ($3)';
      create table public.profiles (id uuid primary key, username text);
      create table public.user_follows (follower_id uuid, following_id uuid);
      create table public.wc65_push_subscriptions (user_id uuid);
      create table public.wc101_phones (user_id uuid);
      create table public.wc65_push_prefs (user_id uuid, posts boolean);
      create table public.wc61_notifications (recipient_id uuid, actor_id uuid, kind text, source_key text unique, created_at timestamptz default now());
      create table public.wc70_lives (id uuid primary key default gen_random_uuid(), host_id uuid, title text, is_public boolean);
      create function public.wc82_is_top(p uuid) returns boolean language sql as 'select $1 = ''${id(1)}''::uuid';
      create function public.wc70_can_watch(p uuid, l uuid) returns boolean language sql as 'select $1 <> ''${id(6)}''::uuid';
      insert into public.profiles select ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'u' || n from generate_series(1, 8) n;
      insert into public.user_follows select f::uuid, h::uuid from unnest(array['${id(3)}','${id(4)}','${id(7)}']) f, unnest(array['${id(1)}','${id(2)}']) h;
      insert into public.wc65_push_subscriptions values ('${id(3)}'), ('${id(6)}'), ('${id(7)}');
      insert into public.wc101_phones values ('${id(3)}'), ('${id(4)}'), ('${id(5)}');
      insert into public.wc65_push_prefs values ('${id(7)}', false);`);
    const sql = await readFile(new URL("../src/lib/live-alerts.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);
    await db.exec("create trigger wc71_on_live after insert on public.wc70_lives for each row execute function public.wc71_on_live()");

    const other = await live(2);
    assert.deepEqual(other.to, [3, 4]); // 4 only has the iPhone app
    assert.equal(other.calls[0].title, "@u2");
    assert.deepEqual((await live(2)).to, []); // once an hour
    await later("61 minutes");
    assert.deepEqual((await live(2)).to, [3, 4]);

    const before = await noted();
    const mine = await live(1);
    assert.deepEqual(mine.to, [3, 4, 5]); // 5 doesn't follow the owner
    assert.equal(mine.calls[0].title, "@u1 is live right now");
    assert.equal((await noted()) - before, 6); // in the app: everybody but the owner and the blocked person
    assert.deepEqual((await live(1)).to, []); // reconnecting
    await later("6 minutes");
    assert.deepEqual((await live(1)).to, [3, 4, 5]); // every time, not once an hour
    await later("6 minutes");
    assert.deepEqual((await live(1, false)).to, [3, 4]); // friends lives stay with followers

    await later("6 minutes");
    await db.exec(`insert into public.profiles select gen_random_uuid(), 'x' || n from generate_series(1, 450) n;
      insert into public.wc101_phones select id from public.profiles where username like 'x%';`);
    const big = await live(1);
    assert.equal(big.to.length, 453);
    assert.ok(big.calls.length === 3 && big.calls.every((c) => c.recipients.length <= 200));

    await later("6 minutes");
    await db.exec("drop table net.sent cascade"); // a broken sender
    await db.exec(`insert into public.wc70_lives (host_id, title, is_public) values ('${id(1)}', 'still starts', true)`);
    assert.equal((await db.query("select count(*)::int as n from public.wc70_lives where title = 'still starts'")).rows[0].n, 1);
  } finally { await db.close(); }
});
