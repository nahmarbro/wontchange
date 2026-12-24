import { beforeEach, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ flags: [] as Record<string, unknown>[], profile: {} as Record<string, unknown>, moderate: vi.fn(), n: 0 }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "me" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/posts.server", () => ({ assertStaff: vi.fn(async () => undefined), recordFlag: vi.fn(), fileAsDataUrl: async () => ({ dataUrl: "data:image/png;base64,AA==", size: 1, type: "image/png" }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = []; let change: Row | null = null;
      const run = () => {
        const hit = (table === "profiles" ? [h.profile] : h.flags).filter((r) => tests.every((t) => t(r)));
        if (change) hit.forEach((r) => Object.assign(r, change));
        return hit;
      };
      const c: Record<string, unknown> = {
        select: () => c, update: (v: Row) => { change = v; return c; },
        insert: async (v: Row) => { h.flags.push({ id: `10000000-0000-4000-8000-00000000000${++h.n}`, resolved: false, ...v }); return { error: null }; },
        eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return c; },
        like: (k: string, v: string) => { tests.push((r) => String(r[k]).startsWith(v.slice(0, -1))); return c; },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (done: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(done),
      };
      return c;
    },
  },
}));
import { modAction, saveProfile } from "@/lib/posts.functions";

const ok = { allowed: true, severity: "none", categories: [], reason: "", needsReview: false }, down = { ...ok, allowed: false, needsReview: true };
const form = { username: "mar", display_name: "Mar", bio: "new", theme_bg: "#111111", theme_fg: "#ffffff", theme_accent: "#ffffff", theme_card: "#222222", music_title: "" };
const open = () => h.flags.filter((f) => !f.resolved);
/** The checker can read words but not look at pictures. */
const noEyes = () => h.moderate.mockImplementation(async (_t: string, media: unknown[]) => (media.length ? down : ok));
beforeEach(() => { h.flags = []; h.n = 0; h.profile = { id: "me", avatar_url: "me/old.png", background_path: null }; h.moderate.mockReset(); });

it("saves a picture right away when it was checked", async () => {
  h.moderate.mockResolvedValue(ok);
  expect(await saveProfile({ data: { ...form, avatarPath: "me/new.png" } })).toMatchObject({ ok: true, message: "Saved.", held: [] });
  expect(h.profile.avatar_url).toBe("me/new.png");
  expect(open()).toHaveLength(0);
});
it("keeps the old picture and lets a mod decide when it couldn't be checked", async () => {
  noEyes();
  const done = await saveProfile({ data: { ...form, avatarPath: "me/new.gif", backgroundPath: "me/bg.jpg" } });
  expect(done).toMatchObject({ ok: true, held: ["avatar", "background"] });
  expect(h.profile).toMatchObject({ bio: "new", avatar_url: "me/old.png", background_path: null });
  for (const f of [...open()]) await modAction({ data: { action: "approve_picture", id: f.id as string } });
  expect(h.profile).toMatchObject({ avatar_url: "me/new.gif", background_path: "me/bg.jpg" });
});
it("only the newest one waits, and a turned down one never shows", async () => {
  noEyes();
  await saveProfile({ data: { ...form, avatarPath: "me/1.png" } });
  await saveProfile({ data: { ...form, avatarPath: "me/2.png" } });
  expect(open().map((f) => f.excerpt)).toEqual(["me/2.png"]);
  await expect(modAction({ data: { action: "approve_picture", id: h.flags[0]!.id as string } })).rejects.toThrow("already handled");
  await modAction({ data: { action: "reject_picture", id: h.flags[1]!.id as string } });
  expect(h.profile.avatar_url).toBe("me/old.png");
  expect(open()).toHaveLength(0);
});
it("still blocks a picture that broke the rules, and one from somebody else's folder", async () => {
  h.moderate.mockResolvedValue({ ...ok, allowed: false, severity: "high", categories: ["sexual"] });
  expect(await saveProfile({ data: { ...form, avatarPath: "me/bad.png" } })).toMatchObject({ ok: false });
  expect(open()).toHaveLength(0);
  h.flags.push({ id: "10000000-0000-4000-8000-000000000009", user_id: "me", source: "held picture:avatar", excerpt: "you/x.png", resolved: false });
  await expect(modAction({ data: { action: "approve_picture", id: "10000000-0000-4000-8000-000000000009" } })).rejects.toThrow("Invalid file");
  expect(h.profile.avatar_url).toBe("me/old.png");
});
it("doesn't save anything when the words couldn't be checked", async () => {
  h.moderate.mockResolvedValue(down);
  expect(await saveProfile({ data: { ...form, avatarPath: "me/new.png" } })).toMatchObject({ ok: false });
  expect(h.profile.bio).toBeUndefined();
  expect(open()).toHaveLength(0);
});
