import { expect, it, vi } from "vitest";
import { getInboxNoteSong, getOwnInboxNote } from "@/lib/notes.functions";

const { from, sign, buckets } = vi.hoisted(() => ({ from: vi.fn(), sign: vi.fn(), buckets: [] as string[] }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from, storage: { from: (b: string) => { buckets.push(b); return { createSignedUrl: sign }; } } } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));

type Call<T> = (o: { context: { userId: string }; data?: unknown }) => Promise<T>;
const song = getInboxNoteSong as unknown as Call<string | null>;
const own = getOwnInboxNote as unknown as Call<{ song_title: string | null } | null>;
const profile = { music_path: null, music_title: "", music_status: "none", suspended: false };

function setup(row: Record<string, unknown>, track: Record<string, unknown> | null = { id: "t1", title: "Nights", artist: "Frank", storage_path: "up/nights.mp3" }) {
  const note = { eq: vi.fn().mockReturnThis(), gt: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: row }) };
  from.mockImplementation((table: string) => ({
    select: () => {
      if (table === "wc_inbox_notes") return note;
      if (table === "wc3_tracks") return { in: async () => ({ data: track ? [track] : [] }), eq: () => ({ maybeSingle: async () => ({ data: track }) }) };
      return {};
    },
  }));
}

it("shows a library song's title on your own note and signs the library file for a short time", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-07T13:00:00Z"));
  sign.mockReset().mockResolvedValue({ data: { signedUrl: "https://example.com/library-song" } });
  buckets.length = 0;
  try {
    const row = { body: "hi", audience: "self", expires_at: "2026-12-07T13:00:30Z", music_path: null, track_id: "t1", photo_path: null, profiles: profile };
    setup(row);
    await expect(own({ context: { userId: "owner" } })).resolves.toMatchObject({ song_title: "Nights — Frank" });
    setup({ expires_at: row.expires_at, music_path: null, track_id: "t1", profiles: profile });
    await expect(song({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBe("https://example.com/library-song");
    expect(sign).toHaveBeenCalledWith("up/nights.mp3", 30);
    expect(buckets).toContain("wc3-music");
  } finally {
    clock.mockRestore();
  }
});

it("gives no song when the track was removed, the note expired, or the owner is paused", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-07T13:00:00Z"));
  sign.mockReset().mockResolvedValue({ data: { signedUrl: "https://example.com/x" } });
  try {
    setup({ expires_at: "2026-12-07T13:00:30Z", music_path: null, track_id: "t1", profiles: profile }, null);
    await expect(song({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBeNull();
    setup({ expires_at: "2026-12-07T13:00:00Z", music_path: null, track_id: "t1", profiles: profile });
    await expect(song({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBeNull();
    setup({ expires_at: "2026-12-07T13:00:30Z", music_path: null, track_id: "t1", profiles: { ...profile, suspended: true } });
    await expect(song({ context: { userId: "owner" }, data: { ownerId: "owner" } })).resolves.toBeNull();
    expect(sign).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});

it("returns a SoundCloud or Spotify link saved on your note, and drops anything else", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-07T13:00:00Z"));
  try {
    const base = { body: "hi", audience: "self", expires_at: "2026-12-07T13:00:30Z", music_path: null, track_id: null, photo_path: null, profiles: profile };
    setup({ ...base, music_link: "https://soundcloud.com/a/b" });
    await expect(own({ context: { userId: "owner" } })).resolves.toMatchObject({ music_link: { provider: "soundcloud", url: "https://soundcloud.com/a/b" } });
    setup({ ...base, music_link: "https://evil.example/a/b" });
    await expect(own({ context: { userId: "owner" } })).resolves.toMatchObject({ music_link: null });
  } finally {
    clock.mockRestore();
  }
});
