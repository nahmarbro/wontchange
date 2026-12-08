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
    storage: {
      from: () => ({
        createSignedUrls: sign,
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://storage.example/public/avatars/${path}` } }),
      }),
    },
  },
}));

it("batches every feed photo and reuses signed links for shared profile music", async () => {
  const rows = Array.from({ length: 60 }, (_, index) => ({
    id: String(index), kind: "post", caption: "", hashtags: [], status: "published",
    media_path: `member/photo-${index}.jpg`, media_type: "image",
    music_path: null, music_title: "", created_at: "2026-12-06T00:00:00Z",
    profiles: {
      id: "member", username: "member", display_name: "", avatar_url: index === 58 ? null : index === 59 ? "https://example.com/avatar.png" : "member/avatar.jpg",
      verified: false, suspended: false, music_path: "member/song.mp3", music_title: "Song",
      music_status: index === 59 ? "pending" : "approved",
    },
  }));
  const feed = await toFeedPosts(rows, true);
  expect(sign).toHaveBeenCalledTimes(1);
  expect(sign.mock.calls[0][0]).toHaveLength(61);
  expect(feed.map((post) => post.media_url)).toEqual(rows.map((row) => `https://storage.example/${row.media_path}`));
  expect(feed[0].profile_music?.url).toBe("https://storage.example/member/song.mp3");
  expect(feed[59].profile_music).toBeUndefined();
  expect(feed[0].author.avatar_url).toBe("https://storage.example/public/avatars/member/avatar.jpg");
  expect(feed[58].author.avatar_url).toBeNull();
  expect(feed[59].author.avatar_url).toBe("https://example.com/avatar.png");
});

it("gives profile pictures and backgrounds plain public links without asking storage to sign them", async () => {
  const { signPath } = await import("@/lib/posts.server");
  sign.mockClear();
  expect(await signPath("avatars", "member/background-1.jpg")).toBe("https://storage.example/public/avatars/member/background-1.jpg");
  expect(await signPath("avatars", "https://example.com/pic.png")).toBe("https://example.com/pic.png");
  expect(await signPath("avatars", null)).toBeNull();
  expect(sign).not.toHaveBeenCalled();
});
