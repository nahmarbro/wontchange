import { webcrypto } from "node:crypto";
import { beforeAll, expect, it, vi } from "vitest";
import { hasLeaked } from "@/lib/leaked-password";

beforeAll(() => { vi.stubGlobal("crypto", webcrypto); });
// "password" scrambles to 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8.
const REST = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";
const answer = (text: string, ok = true) => vi.fn(async (_url: string, _o?: RequestInit) => ({ ok, text: async () => text })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
it("finds a leaked password while sending only the first five letters of its scrambled form", async () => {
  const get = answer(`0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${REST}:9545824\r\n`);
  expect(await hasLeaked("password", get)).toBe(true);
  expect(get.mock.calls[0]![0]).toBe("https://api.pwnedpasswords.com/range/5BAA6");
  expect(JSON.stringify(get.mock.calls)).not.toContain(REST);
  expect(JSON.stringify(get.mock.calls).toLowerCase()).not.toContain('"password"');
});
it("ignores filler lines and never blocks anyone when the list is down", async () => {
  expect(await hasLeaked("password", answer(`${REST}:0\r\n`))).toBe(false);
  expect(await hasLeaked("password", answer("0018A45C4D1DEF81644B54AB7F969B88D65:3"))).toBe(false);
  expect(await hasLeaked("password", answer(REST + ":5", false))).toBe(false);
  expect(await hasLeaked("password", vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe(false);
});
