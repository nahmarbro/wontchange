import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(1), grown = id(2), young = id(3);

test("18+: adults get in, under 18 pauses, and nobody can write the answer themselves", async () => {
  const db = new PGlite();
  const as = async (who, sql) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]);
    await db.exec("set role authenticated");
    try { return (await db.query(sql)).rows[0]?.r; } finally { await db.exec("reset role"); }
  };
  const answer = (who, years, extra = "") => as(who, `select public.wc100_answer((current_date - interval '${years} years' ${extra})::date) r`);
  const state = (who) => as(who, "select public.wc100_state() r");
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to authenticated;
      create table public.profiles (id uuid primary key, suspended boolean not null default false);
      create function public.wc82_is_top(p_user uuid) returns boolean language sql stable as $$ select p_user = '${owner}'::uuid $$;
      insert into public.profiles (id) values ('${owner}'), ('${grown}'), ('${young}');`);
    const sql = await readFile(new URL("../src/lib/adults.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);

    assert.equal(await state(grown), "ask");
    assert.equal(await answer(grown, 18), "ok"); // 18 today
    assert.equal(await state(grown), "ok");
    assert.equal(await answer(young, 18, "+ interval '1 day'"), "under"); // 18 tomorrow
    assert.equal(await state(young), "under");
    assert.equal(await answer(young, 30), "under"); // a second try doesn't work
    assert.equal((await db.query("select suspended from public.profiles where id = $1", [young])).rows[0].suspended, true);

    await db.query("update public.profiles set suspended = false where id = $1", [young]); // staff fixed a typo
    assert.equal(await state(young), "ask");
    assert.equal(await answer(young, 30), "ok");

    await assert.rejects(answer(owner, 5), /owner/);
    await assert.rejects(answer(owner, 200), /real birth date/);
    assert.equal(await state(owner), "ask");
    await assert.rejects(as(owner, "select adult r from public.wc100_ages"), { code: "42501" });
    await db.exec("set role anon");
    await assert.rejects(db.query("select public.wc100_state()"), { code: "42501" });
  } finally { await db.close(); }
});
