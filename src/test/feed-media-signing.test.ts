import { expect, it, vi } from "vitest";
import { toFeedPosts } from "@/lib/posts.server";

const { sign } = vi.hoisted(() => ({
  sign: vi.fn(async (paths: string[]) => ({
    data: paths.map((path) => ({ path, signedUrl: `https://storage.example/${path}`, error: null })),
    error: null,
  })),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({ select: () => ({ in: async () => ({ data: [] }) }) }),
    storage: { from: () => ({ createSignedUrls: sign }) },
  },
}));

it("batches every feed photo and reuses signed links for shared profile music", async () => {
  const rows = Array.from({ length: 60 }, (_, index) => ({
    id: String(index), kind: "post", caption: "", hashtags: [], status: "published",
    media_path: `member/photo-${index}.jpg`, media_type: "image",
    music_path: null, music_title: "", created_at: "2026-12-06T00:00:00Z",
    profiles: {
      id: "member", username: "member", display_name: "", avatar_url: "member/avatar.jpg",
      verified: false, suspended: false, music_path: "member/song.mp3", music_title: "Song",
      music_status: index === 59 ? "pending" : "approved",
    },
  }));
  const feed = await toFeedPosts(rows, true);
  expect(sign).toHaveBeenCalledTimes(2);
  expect(sign.mock.calls[0][0]).toHaveLength(61);
  expect(feed.map((post) => post.media_url)).toEqual(rows.map((row) => `https://storage.example/${row.media_path}`));
  expect(feed[0].profile_music?.url).toBe("https://storage.example/member/song.mp3");
  expect(feed[59].profile_music).toBeUndefined();
});
