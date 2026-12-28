import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Verdict } from "./moderation";
import { resolveShortMusicLink } from "./music-links";
import { isVideo, videoLink } from "./videos.server";

export type FeedPost = {
  id: string;
  kind: "post" | "story";
  caption: string;
  hashtags: string[];
  media_url: string | null;
  media_type: "image" | "video" | null;
  /** Starts out blurred, and why. */
  blur?: "revealing" | "drugs" | null;
  music_url: string | null;
  music_title: string;
  library_music?: { url: string; title: string };
  music_link?: { provider: "soundcloud" | "spotify"; url: string };
  profile_music?: { url: string; title: string };
  status: string;
  created_at: string;
  author: { id: string; username: string; display_name: string; avatar_url: string | null; verified: boolean };
};

type Row = {
  id: string; kind: string; caption: string; hashtags: string[]; media_path: string | null; media_type: string | null;
  music_path: string | null; music_title: string; status: string; created_at: string;
  profiles: { id: string; username: string; display_name: string; avatar_url: string | null; verified: boolean; music_path: string | null; music_title: string; music_status: string; suspended: boolean } | null;
};

export const POST_SELECT = "id, kind, caption, hashtags, media_path, media_type, music_path, music_title, status, created_at, profiles!inner(id, username, display_name, avatar_url, verified, suspended, music_path, music_title, music_status)";

async function sign(bucket: string, path: string | null): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  // Profile pictures and backgrounds live in the public avatars bucket, so they need no signed link (each one is a rate-limited request).
  if (bucket === "avatars") return supabaseAdmin.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  if (isVideo(path)) return videoLink(path);
  const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, 60 * 60 * 6);
  return data?.signedUrl ?? null;
}

async function signBatch(bucket: "media", paths: (string | null | undefined)[]) {
  const urls = new Map<string, string>();
  const storagePaths = new Set<string>();
  for (const path of paths) {
    if (!path) continue;
    if (/^https?:\/\//.test(path)) urls.set(path, path);
    else if (isVideo(path)) urls.set(path, await videoLink(path));
    else storagePaths.add(path);
  }
  if (storagePaths.size) {
    const { data, error } = await supabaseAdmin.storage.from(bucket)
      .createSignedUrls([...storagePaths], 60 * 60 * 6);
    if (error) console.error(`[WONTCHANGE] Unable to sign ${bucket} links`, error.message);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
    }
  }
  return urls;
}

async function getLibraryMusic(rows: Row[]) {
  const postIds = rows.filter((row) => row.status === "published" || row.status === "friends").map((row) => row.id);
  const music = new Map<string, { url: string; title: string }>();
  if (!postIds.length) return music;

  // These shared-library tables predate the generated Supabase types.
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { data: links } = await db.from("wc3_post_music").select("post_id, track_id").in("post_id", postIds);
  if (!links?.length) return music;
  const trackIds = [...new Set(links.map((link) => link.track_id))];
  const { data: tracks } = await db.from("wc3_tracks").select("id, title, artist, storage_path").in("id", trackIds);
  const signedTracks = new Map(await Promise.all((tracks ?? []).map(async (track) => {
    const { data } = await supabaseAdmin.storage.from("wc3-music").createSignedUrl(track.storage_path, 60 * 60 * 6);
    const title = [track.title, track.artist].filter(Boolean).join(" — ");
    return [track.id, data?.signedUrl ? { url: data.signedUrl, title } : null] as const;
  })));
  for (const link of links) {
    const track = signedTracks.get(link.track_id);
    if (track) music.set(link.post_id, track);
  }
  return music;
}

async function getMusicLinks(rows: Row[]) {
  const postIds = rows.filter((row) => row.status === "published" || row.status === "friends").map((row) => row.id);
  const links = new Map<string, { provider: "soundcloud" | "spotify"; url: string }>();
  if (!postIds.length) return links;
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { data } = await db.from("wc65_post_music_links").select("post_id, provider, url").in("post_id", postIds);
  for (const row of data ?? []) {
    if (!((row.provider === "soundcloud" || row.provider === "spotify") && typeof row.url === "string")) continue;
    let link = { provider: row.provider as "soundcloud" | "spotify", url: row.url as string };
    // Links saved as short share links are expanded once, here, so they can play inside the post.
    if (/^https:\/\/(on\.soundcloud\.com|spotify\.link)\//.test(link.url)) {
      const full = await resolveShortMusicLink(link);
      if (full.url !== link.url) {
        link = full;
        await db.from("wc65_post_music_links").update({ url: full.url }).eq("post_id", row.post_id);
      }
    }
    links.set(row.post_id, link);
  }
  return links;
}

async function getBlurs(rows: Row[]) {
  const ids = rows.filter((row) => row.media_path).map((row) => row.id), blurs = new Map<string, "revealing" | "drugs">();
  if (!ids.length) return blurs;
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { data, error } = await db.from("wc102_blurred").select("post_id, why").in("post_id", ids);
  // Not knowing means covering all of them until the next look, never showing one that should be blurred.
  if (error) { console.error("[WONTCHANGE] Unable to read blurs", error.message); for (const id of ids) blurs.set(id, "revealing"); }
  for (const row of data ?? []) if (row.why === "revealing" || row.why === "drugs") blurs.set(row.post_id, row.why);
  return blurs;
}

function publicAvatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  // Profile pictures are stored in the public avatars bucket.
  return supabaseAdmin.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}

export async function toFeedPosts(rows: unknown[], includeProfileMusic = false): Promise<FeedPost[]> {
  const posts = rows as Row[];
  const profileMusicPaths = posts.map((post) => {
    const profile = post.profiles;
    return includeProfileMusic && post.kind === "post" && post.status === "published" &&
      profile && !profile.suspended && profile.music_status === "approved"
      ? profile.music_path
      : null;
  });
  const [mediaUrls, libraryMusic, musicLinks, blurs] = await Promise.all([
    signBatch("media", posts.flatMap((post, index) => [post.media_path, post.music_path, profileMusicPaths[index]])),
    getLibraryMusic(posts),
    getMusicLinks(posts),
    getBlurs(posts),
  ]);
  return posts.map((r, index) => {
    const musicUrl = mediaUrls.get(r.music_path ?? "") ?? null;
    const libraryTrack = libraryMusic.get(r.id);
    const profileUrl = !musicUrl && !libraryTrack ? mediaUrls.get(profileMusicPaths[index] ?? "") : undefined;
    const profileTrack = profileUrl ? { url: profileUrl, title: r.profiles?.music_title || "Profile music" } : undefined;
    return {
      id: r.id,
      kind: r.kind === "story" ? "story" : "post",
      caption: r.caption,
      hashtags: r.hashtags,
      media_url: mediaUrls.get(r.media_path ?? "") ?? null,
      media_type: r.media_type === "image" || r.media_type === "video" ? r.media_type : null,
      blur: blurs.get(r.id) ?? null,
      music_url: musicUrl,
      music_title: r.music_title,
      library_music: libraryTrack,
      music_link: musicLinks.get(r.id),
      profile_music: profileTrack,
      status: r.status,
      created_at: r.created_at,
      author: {
        id: r.profiles?.id ?? "",
        username: r.profiles?.username ?? "",
        display_name: r.profiles?.display_name ?? "",
        avatar_url: publicAvatarUrl(r.profiles?.avatar_url),
        verified: r.profiles?.verified ?? false,
      },
    };
  });
}

export async function signPath(bucket: "media" | "avatars", path: string | null) {
  return sign(bucket, path);
}

/** Download an uploaded file as a data URL for the AI check (video/audio). */
export async function fileAsDataUrl(bucket: "media" | "avatars", path: string): Promise<{ dataUrl: string; size: number; type: string }> {
  const { data, error } = await supabaseAdmin.storage.from(bucket).download(path);
  if (error || !data) throw new Error("Upload not found.");
  const buf = new Uint8Array(await data.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { dataUrl: `data:${data.type};base64,${btoa(bin)}`, size: buf.length, type: data.type };
}

/** Record a safety flag; any child-safety violation, or 3 serious flags in 24h, pauses the account. */
export async function recordFlag(userId: string, source: string, v: Verdict, excerpt: string, postId?: string) {
  if (v.severity === "none") return;
  await supabaseAdmin.from("moderation_flags").insert({
    user_id: userId,
    source,
    severity: v.severity === "critical" ? "critical" : v.severity === "high" ? "high" : "low",
    categories: v.categories,
    reason: v.reason,
    excerpt: excerpt.slice(0, 300),
    ...(postId ? { post_id: postId } : {}),
  });
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await supabaseAdmin
    .from("moderation_flags")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("severity", ["high", "critical"])
    .gte("created_at", since);
  if ((v.severity === "critical" && v.categories.includes("child_safety")) || (count ?? 0) >= 3) {
    await supabaseAdmin.from("profiles").update({ suspended: true }).eq("id", userId);
  }
}

export async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "moderator"]);
  if (!data || data.length === 0) throw new Error("Moderators only.");
}
