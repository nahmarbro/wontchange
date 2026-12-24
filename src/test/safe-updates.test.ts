import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Supabase refuses an update or delete with no "where" when it comes from the app, even inside a function.
it("never updates or deletes without a where in the owner settings", () => {
  for (const file of ["owner.sql", "co-owner.sql", "one-live.sql"]) {
    const sql = readFileSync(`src/lib/${file}`, "utf8").replace(/--[^\n]*/g, "");
    const changes = sql.split(";").filter((s) => /(^|\s)(update public\.\w+ set|delete from)\s/i.test(s));
    expect(changes.length).toBeGreaterThan(0);
    for (const change of changes) expect(change).toMatch(/\swhere\s/i);
  }
});
