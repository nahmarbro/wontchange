import { expect, it, vi } from "vitest";
import { getContactInboxNotes, getInboxNoteSong } from "@/lib/notes.functions";

const { from, sign } = vi.hoisted(() => ({ from: vi.fn(), sign: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from, storage: { from: () => ({ createSignedUrl: sign }) } } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));

const getNotes = getContactInboxNotes as unknown as (options: { context: { userId: string } }) => Promise<unknown>;

it("limits shared notes to unblocked mutual followers and excludes expired or private notes", async () => {
  const notes = {
    in: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [] }),
  };
  const blockList = vi.fn().mockResolvedValue({ data: [
    { blocker_id: "viewer", blocked_id: "blocked-by-me" },
    { blocker_id: "blocked-me", blocked_id: "viewer" },
  ] });
  from.mockImplementation((table: string) => ({
    select: (columns: string) => {
      if (table === "profiles") return { eq: () => ({ single: async () => ({ data: { suspended: false } }) }) };
      if (table === "wc3_blocks") return { or: blockList };
      if (table === "wc_inbox_notes") return notes;
      return { eq: async () => columns === "following_id" ? {
        data: ["mutual", "following-only", "blocked-by-me", "blocked-me"].map((following_id) => ({ following_id })),
      } : {
        data: ["mutual", "follower-only", "blocked-by-me", "blocked-me"].map((follower_id) => ({ follower_id })),
      } };
    },
  }));

  await expect(getNotes({ context: { userId: "viewer" } })).resolves.toEqual([]);
  expect(blockList).toHaveBeenCalledWith("blocker_id.eq.viewer,blocked_id.eq.viewer");
  expect(notes.in).toHaveBeenCalledWith("user_id", ["mutual"]);
  expect(notes.eq).toHaveBeenCalledWith("audience", "contacts");
  expect(notes.eq).toHaveBeenCalledWith("profiles.suspended", false);
  expect(notes.gt).toHaveBeenCalledWith("expires_at", expect.any(String));

  blockList.mockResolvedValueOnce({ error: { message: "Unavailable" } });
  notes.in.mockClear();
  await expect(getNotes({ context: { userId: "viewer" } })).rejects.toThrow("Could not load shared notes.");
  expect(notes.in).not.toHaveBeenCalled();
});

it("rechecks visibility and current song approval before signing a short-lived link", async () => {
  const getSong = getInboxNoteSong as unknown as (options: {
    context: { userId: string };
    data: { ownerId: string };
  }) => Promise<string | null>;
  const path = "owner/song.m4a";
  const profile = { music_path: path, music_title: "Song", music_status: "approved", suspended: false };
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-06T13:00:00Z"));
  sign.mockReset().mockResolvedValue({ data: { signedUrl: "https://example.com/song" } });
  const row = { expires_at: "2026-12-06T13:00:17Z", music_path: path, profiles: profile };
  const note = {
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: row }),
  };
  from.mockImplementation((table: string) => ({
    select: () => {
      if (table === "wc_inbox_notes") return note;
      if (table === "profiles") return { eq: () => ({ single: async () => ({ data: { suspended: false } }) }) };
      if (table === "wc3_blocks") return { or: async () => ({ data: [{ blocker_id: "owner", blocked_id: "viewer" }] }) };
      return { eq: async () => ({ data: [{ follower_id: "owner", following_id: "owner" }] }) };
    },
  }));
  try {
    await expect(getSong({ context: { userId: "viewer" }, data: { ownerId: "owner" } })).resolves.toBeNull();
    expect(note.maybeSingle).not.toHaveBeenCalled();
    await expect(getSong({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBe("https://example.com/song");
    expect(sign).toHaveBeenCalledWith(path, 17);
    sign.mockClear();

    note.maybeSingle.mockResolvedValueOnce({ data: { ...row, profiles: { ...profile, music_status: "pending" } } });
    await expect(getSong({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBeNull();
    note.maybeSingle.mockResolvedValueOnce({ data: { ...row, expires_at: "2026-12-06T13:00:00Z" } });
    await expect(getSong({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBeNull();
    expect(sign).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});
