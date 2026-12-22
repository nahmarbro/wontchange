import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// A primary key of only (user_id, post_id) turns this into a posts<->profiles join table for the API and takes the whole feed down.
it("keeps Then vs. now from looking like a join table between posts and profiles", () => {
  const sql = readFileSync("src/lib/minds.sql", "utf8");
  const table = sql.slice(sql.indexOf("create table if not exists public.wc67_then_now"), sql.indexOf("wc67_then_now_post on"));
  expect(table).toContain("id uuid primary key");
  expect(table).not.toMatch(/primary key \(/);
});
