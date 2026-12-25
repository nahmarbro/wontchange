import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const phone = (c) => c.repeat(64);

test("iPhone alerts: only your own phones, five at most, and nobody can read them", async () => {
  const db = new PGlite();
  const as = async (who, sql) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]);
    await db.exec("set role authenticated");
    try { return (await db.query(sql)).rows[0]?.r; } finally { await db.exec("reset role"); }
  };
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to authenticated;
      create table public.profiles (id uuid primary key);
      create function public.wc61_assert_active() returns void language sql as 'select';
      insert into public.profiles values ('${id(1)}'), ('${id(2)}');`);
    const sql = await readFile(new URL("../src/lib/ios-push.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);
    const on = (who, c) => as(who, `select public.wc101_phone_on('${phone(c)}') r`), isOn = (who, c) => as(who, `select public.wc101_phone_is_on('${phone(c)}') r`);
    await on(id(1), "a");
    assert.equal(await isOn(id(1), "a"), true);
    assert.equal(await isOn(id(2), "a"), false);
    await as(id(2), `select public.wc101_phone_off('${phone("a")}') r`); // not theirs
    assert.equal(await isOn(id(1), "a"), true);
    await on(id(2), "a"); // same phone, other account
    assert.equal(await isOn(id(1), "a"), false);
    for (const c of ["b", "c", "d", "e", "f"]) await on(id(1), c);
    await assert.rejects(on(id(1), "0"), /up to 5/);
    await on(id(1), "b"); // already one of the five
    await assert.rejects(as(id(1), "select public.wc101_phone_on('nope') r"), /Invalid/);
    await assert.rejects(as(id(1), "select token r from public.wc101_phones"), { code: "42501" });
  } finally { await db.close(); }
});
