import { expect, it, vi } from "vitest";
import { getContactInboxNotes } from "@/lib/notes.functions";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from } }));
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
