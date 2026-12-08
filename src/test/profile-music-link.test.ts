import { beforeEach, expect, it, vi } from "vitest";
import { saveProfileMusicLink } from "@/lib/profile-music-link.functions";

const h = vi.hoisted(() => ({ upsert: vi.fn(), del: vi.fn(), suspended: false }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => table === "profiles"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { suspended: h.suspended } }) }) }) }
      : { upsert: h.upsert, delete: () => ({ eq: h.del }) },
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
const save = saveProfileMusicLink as unknown as (o: { context: { userId: string }; data: { url: string | null } }) => Promise<{ ok: true; link: unknown }>;

beforeEach(() => {
  h.suspended = false;
  h.upsert.mockReset().mockResolvedValue({ error: null });
  h.del.mockReset().mockResolvedValue({ error: null });
});

it("saves only your own SoundCloud or Spotify link", async () => {
  await expect(save({ context: { userId: "u1" }, data: { url: "https://open.spotify.com/track/abc?si=1" } })).resolves.toMatchObject({ link: { provider: "spotify", url: "https://open.spotify.com/track/abc" } });
  expect(h.upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "u1", provider: "spotify", url: "https://open.spotify.com/track/abc" }), { onConflict: "user_id" });
});

it("refuses other sites and paused accounts, and can clear the link", async () => {
  await expect(save({ context: { userId: "u1" }, data: { url: "https://example.com/a/b" } })).rejects.toThrow(/SoundCloud or Spotify/);
  h.suspended = true;
  await expect(save({ context: { userId: "u1" }, data: { url: "https://soundcloud.com/a/b" } })).rejects.toThrow(/active profile/);
  expect(h.upsert).not.toHaveBeenCalled();
  await expect(save({ context: { userId: "u1" }, data: { url: null } })).resolves.toMatchObject({ link: null });
  expect(h.del).toHaveBeenCalledWith("user_id", "u1");
});
