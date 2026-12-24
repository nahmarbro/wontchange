import { beforeEach, expect, it, vi } from "vitest";
const me = "11111111-1111-4111-8111-111111111111", trackId = "22222222-2222-4222-8222-222222222222";
const h = vi.hoisted(() => ({ moderate: vi.fn(), upload: vi.fn(), remove: vi.fn(), upsert: vi.fn(), rpc: vi.fn(), rows: {} as Record<string, unknown> }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "11111111-1111-4111-8111-111111111111" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc, storage: { from: () => ({ upload: h.upload, remove: h.remove }) }, from: (table: string) => ({ upsert: h.upsert, delete: () => ({ eq: async () => ({ error: null }) }), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.rows[table] ?? null, error: null }) }) }) }) } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
import { removeTrackCover, setTrackCover } from "@/lib/track-covers.functions";

const ok = { allowed: true, needsReview: false, categories: [], severity: "none", reason: "" };
const data = { trackId, picture: "data:image/jpeg;base64,/9j/AAAA" };
beforeEach(() => {
  h.moderate.mockReset().mockResolvedValue(ok); h.upload.mockReset().mockResolvedValue({ error: null }); h.remove.mockReset().mockResolvedValue({}); h.upsert.mockReset().mockResolvedValue({ error: null }); h.rpc.mockReset().mockResolvedValue({ data: false, error: null });
  h.rows = { wc3_tracks: { title: "Osama", uploader_id: me }, profiles: { suspended: false }, wc85_track_covers: { path: "old.jpg" } };
});

it("saves the picture it checked and clears the old one", async () => {
  expect(await setTrackCover({ data })).toEqual({ ok: true });
  expect(h.moderate.mock.calls[0]![2]).toEqual({ requireMediaReview: true, workersImageReview: true });
  const path = h.upload.mock.calls[0]![0] as string;
  expect(path).toMatch(/^11111111-1111-4111-8111-111111111111\/[0-9a-f-]{36}\.jpg$/);
  expect(h.upsert.mock.calls[0]![0]).toMatchObject({ track_id: trackId, path, added_by: me });
  expect(h.remove).toHaveBeenCalledWith(["old.jpg"]);
});
it("keeps a cover out when it's blocked or couldn't be checked", async () => {
  h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, severity: "high", categories: ["sexual"] });
  await expect(setTrackCover({ data })).rejects.toThrow();
  h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, needsReview: true });
  await expect(setTrackCover({ data })).rejects.toThrow("couldn't be safety-checked");
  expect(h.upload).not.toHaveBeenCalled(); expect(h.upsert).not.toHaveBeenCalled();
});
it("lets only the person who added the song, or the owners, change its cover", async () => {
  h.rows.wc3_tracks = { title: "Osama", uploader_id: "someone-else" };
  await expect(setTrackCover({ data })).rejects.toThrow("Only the person who added this song");
  await expect(removeTrackCover({ data: { trackId } })).rejects.toThrow("Only the person who added this song");
  expect(h.moderate).not.toHaveBeenCalled();
  h.rpc.mockResolvedValue({ data: true, error: null });
  expect(await setTrackCover({ data })).toEqual({ ok: true });
  h.rows.profiles = { suspended: true };
  await expect(setTrackCover({ data })).rejects.toThrow("can't do that right now");
});
it("takes only small JPEG pictures", async () => {
  await expect(setTrackCover({ data: { trackId, picture: "data:text/html;base64,/9j/AAAA" } })).rejects.toThrow();
  await expect(setTrackCover({ data: { trackId, picture: `data:image/jpeg;base64,/9j/${"A".repeat(600_000)}` } })).rejects.toThrow();
});
