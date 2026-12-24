import { expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ roles: [] as { role: string }[] }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ in: async () => ({ data: h.roles }) }) }) }) } }));
import { staffPass } from "@/lib/posts.server";

const held = { allowed: false, needsReview: true, severity: "none" as const, categories: [], reason: "Could not check the attachment" };
it("only staff skip the wait, and only when nothing was found", async () => {
  h.roles = [];
  expect((await staffPass("u", held)).allowed).toBe(false);
  h.roles = [{ role: "admin" }];
  expect(await staffPass("u", held)).toMatchObject({ allowed: true, needsReview: false });
  expect((await staffPass("u", { ...held, severity: "high" })).allowed).toBe(false);
  expect((await staffPass("u", { ...held, needsReview: false })).allowed).toBe(false);
});
