import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mod = id(1), grown = id(2), unasked = id(3), post = id(9);

test("blur: adults choose, only staff mark, and everybody's screen can tell", async () => {
  const db = new PGlite();
  const as = async (who, sql, role = "authenticated") => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]);
    await db.exec(`set role ${role}`);
    try { return (await db.query(sql)).rows[0]?.r; } finally { await db.exec("reset role"); }
  };
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to authenticated, anon;
      create table public.profiles (id uuid primary key);
      create table public.posts (id uuid primary key, user_id uuid);
      create function public.wc61_assert_active() returns void language sql as 'select';
      create function public.wc100_state() returns text language sql stable as $$ select case when auth.uid() = '${unasked}' then 'ask' else 'ok' end $$;
      create function public.wc92_rank(p_user uuid) returns int language sql stable as $$ select case when p_user = '${mod}' then 3 else 0 end $$;
      create table public.said (what text);
      create function public.wc92_add(a uuid, b text, c uuid, d text) returns void language sql security definer as 'insert into public.said values (b)';
      insert into public.profiles values ('${mod}'), ('${grown}'), ('${unasked}');
      insert into public.posts values ('${post}', '${grown}');`);
    const sql = await readFile(new URL("../src/lib/blur.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);

    assert.deepEqual(await as(grown, "select public.wc102_mine() r"), { adult: true, revealing: false, drugs: false });
    await as(grown, "select public.wc102_show(true, false) r");
    assert.deepEqual(await as(grown, "select public.wc102_mine() r"), { adult: true, revealing: true, drugs: false });
    assert.deepEqual(await as(unasked, "select public.wc102_mine() r"), { adult: false, revealing: false, drugs: false });
    await assert.rejects(as(unasked, "select public.wc102_show(true, true) r"), /18 and older/);

    await assert.rejects(as(grown, `select public.wc102_mark('${post}', 'revealing') r`), /Staff only/);
    await assert.rejects(as(grown, `insert into public.wc102_blurred values ('${post}', 'revealing')`), { code: "42501" });
    await as(mod, `select public.wc102_mark('${post}', 'revealing') r`);
    assert.equal(await as("", "select why r from public.wc102_blurred", "anon"), "revealing");
    await assert.rejects(as(grown, "delete from public.wc102_blurred"), { code: "42501" });
    await as(mod, `select public.wc102_mark('${post}', null) r`);
    assert.equal(await as("", "select why r from public.wc102_blurred", "anon"), undefined);
    await assert.rejects(as(grown, "select revealing r from public.wc102_shown"), { code: "42501" });
    await assert.rejects(as("", "select public.wc102_mine() r", "anon"), { code: "42501" });
    assert.deepEqual((await db.query("select what from public.said")).rows.map((r) => r.what), ["blur_post", "unblur_post"]);
  } finally { await db.close(); }
});
