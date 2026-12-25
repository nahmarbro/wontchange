import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>>, fail: false }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => (h.fail ? { data: null, error: { message: "x" } } : { data: h.tables[t] ?? null, error: null }) }) }),
  upsert: async (v: object) => { h.tables[t] = { passed: false, session: null, tries: 0, tried_on: "", ...h.tables[t], ...v }; return { error: null }; },
  update: (v: object) => ({ eq: async () => { h.tables[t] = { ...h.tables[t], ...v }; return { error: null }; } }),
}) } }));
import { stateOf, yearsOld } from "@/lib/id-check";
import { idState, startId } from "@/lib/id-check.server";

const ME = "11111111-1111-4111-8111-111111111111", SESSION = "vs_123456789";
let calls: [string, string, string][] = [];
const stripe = (session: object) => { calls = []; vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { calls.push([init.method!, url.replace("https://api.stripe.com/v1/identity/verification_sessions", ""), String(init.body ?? "")]); return { ok: true, json: async () => ({ id: SESSION, client_reference_id: ME, url: "https://verify.stripe.com/x", status: "requires_input", ...session }) }; })); };
beforeEach(() => { h.tables = {}; h.fail = false; process.env.STRIPE_IDENTITY_KEY = "rk_test_abc"; stripe({}); });

it("reads the state from Cloudflare, only in the US", () => {
  const from = (cf?: object) => stateOf(Object.assign(new Request("https://x.test"), { cf }) as Request);
  expect(from({ country: "US", regionCode: "TN" })).toBe("TN");
  expect(from({ country: "GE", regionCode: "TN" })).toBeNull();
  expect(from()).toBeNull();
  expect(yearsOld({ day: 26, month: 12, year: 2008 }, new Date("2026-12-25T12:00:00Z"))).toBe(17);
  expect(yearsOld({ day: 25, month: 12, year: 2008 }, new Date("2026-12-25T12:00:00Z"))).toBe(18);
});

it("only asks in those states, and only once the key is there", async () => {
  expect(await idState(ME, "NY")).toEqual({ step: "off" });
  expect(await idState(ME, null)).toEqual({ step: "off" });
  expect(await idState(ME, "MS")).toMatchObject({ step: "ask", place: "Mississippi" });
  process.env.STRIPE_IDENTITY_KEY = "sk_live_everything";
  expect(await idState(ME, "MS")).toEqual({ step: "off" });
});

describe("the check", () => {
  it("starts one, reuses it, and stops after three new ones a day", async () => {
    expect(await startId(ME, "GA", "https://app.test")).toEqual({ url: "https://verify.stripe.com/x" });
    expect(calls.at(-1)![2]).toContain("require_matching_selfie");
    expect(h.tables.wc103_ids).toMatchObject({ session: SESSION, tries: 1 });
    await startId(ME, "GA", "https://app.test");
    expect(h.tables.wc103_ids).toMatchObject({ tries: 1 });
    stripe({ status: "canceled", url: null });
    h.tables.wc103_ids = { ...h.tables.wc103_ids, tries: 3 };
    await expect(startId(ME, "GA", "https://app.test")).rejects.toThrow("tomorrow");
  });
  it("lets an adult in, keeps nothing else, and has Stripe erase it", async () => {
    h.tables.wc103_ids = { session: SESSION, passed: false };
    stripe({ status: "verified", verified_outputs: { dob: { day: 1, month: 1, year: 1990 } } });
    expect(await idState(ME, "TN")).toMatchObject({ step: "passed" });
    expect(h.tables.wc103_ids).toMatchObject({ passed: true, session: null });
    expect(JSON.stringify(h.tables)).not.toContain("1990");
    expect(calls.at(-1)!.slice(0, 2)).toEqual(["POST", `/${SESSION}/redact`]);
  });
  it("pauses an account whose ID is under 18", async () => {
    h.tables.wc103_ids = { session: SESSION, passed: false };
    stripe({ status: "verified", verified_outputs: { dob: { day: 1, month: 1, year: new Date().getUTCFullYear() - 16 } } });
    expect(await idState(ME, "TN")).toMatchObject({ step: "under" });
    expect(h.tables.profiles).toEqual({ suspended: true });
    expect(h.tables.wc100_ages).toMatchObject({ adult: false });
  });
  it("never passes somebody else's check, one still running, or one without a birth date", async () => {
    for (const s of [{ status: "verified", client_reference_id: "someone", verified_outputs: { dob: { day: 1, month: 1, year: 1990 } } }, { status: "processing" }, { status: "verified", verified_outputs: { dob: null } }, { last_error: { code: "document_expired" } }]) {
      h.tables = { wc103_ids: { session: SESSION, passed: false } }; stripe(s);
      expect((await idState(ME, "TN")).step).not.toBe("passed");
      expect(h.tables.wc103_ids).toMatchObject({ passed: false });
    }
  });
});
