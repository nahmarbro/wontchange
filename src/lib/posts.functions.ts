import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { extractHashtags } from "./hashtags";
import { blockedMessage, combine, fineToFeature } from "./moderation";
import { parseMusicLink, resolveShortMusicLink } from "./music-links";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const ownPath = z.string().max(300).nullable();

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

function logReadError(operation: string, error: { message: string; code?: string; details?: string; hint?: string }) {
  // Keep database diagnostics in server logs; never send raw database details to visitors.
  console.error(`[WONTCHANGE] ${operation} failed`, {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
  });
}

// ---------- Public reads (only published posts from active members) ----------

export const FEED_PAGE_SIZE = 60;

export const getFeed = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({
    tag: z.string().max(40).optional(),
    q: z.string().trim().min(2).max(40).optional(),
    username: z.string().max(24).optional(),
    before: z.object({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid() }).optional(),
    /** Fetch one extra post, to know whether there is another page. */
    lookAhead: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    let q = db.from("posts").select(POST_SELECT).eq("status", "published").eq("profiles.suspended", false).eq("kind", "post").is("expires_at", null);
    if (data.tag) q = q.contains("hashtags", [data.tag.toLowerCase()]);
    if (data.username) q = q.eq("profiles.username", data.username.toLowerCase());
    // Words search the caption of published posts only; wildcard characters are stripped so they match literally.
    if (data.q) q = q.ilike("caption", `%${data.q.replace(/[%_\\,()]/g, " ").trim()}%`);
    if (data.before) {
      const { createdAt, id } = data.before;
      q = q.or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`);
    }
    const { data: rows, error } = await q
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(FEED_PAGE_SIZE + (data.lookAhead ? 1 : 0));
    if (error) {
      logReadError("getFeed", error);
      throw new Error("Couldn't load posts. Check the server logs for [WONTCHANGE] getFeed.");
    }
    return toFeedPosts(rows ?? [], !data.username && !data.tag && !data.q);
  });

/** The posts the owner and co-owners keep at the top of the feed, the owner's first. */
export const getPinnedPosts = createServerFn({ method: "GET" }).handler(async () => {
  const db = await admin();
  const { POST_SELECT, toFeedPosts } = await import("./posts.server");
  const looks = await (db as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("wc82_looks");
  const ids = ((looks.data ?? []) as { post?: string | null }[]).flatMap((look) => look.post ?? []);
  if (looks.error || !ids.length) return [];
  const { data, error } = await db.from("posts").select(POST_SELECT).in("id", ids).eq("status", "published").eq("profiles.suspended", false).eq("kind", "post").is("expires_at", null);
  if (error) { logReadError("getPinnedPosts", error); return []; }
  return (await toFeedPosts(data ?? [], true)).sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
});

/** The fit staff picked today, if there is one. */
export const getSpotlight = createServerFn({ method: "GET" }).handler(async () => {
  const db = await admin();
  const { POST_SELECT, toFeedPosts } = await import("./posts.server");
  const now = await (db as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("wc92_now");
  if (now.error || !now.data) return null;
  const { data, error } = await db.from("posts").select(POST_SELECT).eq("id", now.data as string).eq("status", "published").eq("profiles.suspended", false);
  if (error) { logReadError("getSpotlight", error); return null; }
  return (await toFeedPosts(data ?? [], true))[0] ?? null;
});

export const APP_UPDATE_TAG = "appupdate";
/** The database allows this limit plus the announcement marker. */
export const ANNOUNCEMENT_MAX_CHARS = 10_000;
const ANNOUNCEMENT_LIFETIME_MS = 3 * 60 * 60 * 1000;

export const publishAppAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ text: z.string().trim().min(1).max(ANNOUNCEMENT_MAX_CHARS) }).parse(data))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const ownerDb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data: owner, error: ownerError } = await ownerDb.rpc("wc_is_owner", { _uid: context.userId });
    if (ownerError || owner !== true) {
      // Co-owners can message everyone too.
      const { data: runs, error: runsError } = await ownerDb.rpc("wc82_runs_app");
      if (runsError || runs !== true) return { ok: false, message: "Only the app owner can publish here." };
    }

    const { data: profile, error: profileError } = await db.from("profiles")
      .select("suspended")
      .eq("id", context.userId)
      .maybeSingle();
    if (profileError || !profile || profile.suspended) {
      return { ok: false, message: "An active profile is required to publish." };
    }

    const caption = `${data.text}\n\n#${APP_UPDATE_TAG}`;
    const { error } = await db.from("posts").insert({
      user_id: context.userId,
      kind: "post",
      caption,
      hashtags: extractHashtags(caption),
      status: "published",
      expires_at: new Date(Date.now() + ANNOUNCEMENT_LIFETIME_MS).toISOString(),
    });
    if (error) {
      logReadError("publishAppAnnouncement", error);
      return { ok: false, message: "Could not publish the announcement. Try again." };
    }
    return { ok: true, message: "Announcement published." };
  });

export const getAppAnnouncement = createServerFn({ method: "GET" }).handler(async () => {
  const db = await admin();
  const { data: admins, error: roleError } = await db.from("user_roles").select("user_id").eq("role", "admin");
  if (roleError) throw roleError;
  if (!admins.length) return null;
  const { data, error } = await db
    .from("posts")
    .select("id, caption, created_at, expires_at, profiles!inner(suspended)")
    .eq("status", "published")
    .eq("kind", "post")
    .eq("profiles.suspended", false)
    .in("user_id", admins.map(({ user_id }) => user_id))
    .contains("hashtags", [APP_UPDATE_TAG])
    .not("expires_at", "is", null)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.expires_at) return null;
  return {
    id: data.id,
    createdAt: data.created_at,
    expiresAt: data.expires_at,
    text: Date.parse(data.expires_at) > Date.now() ? data.caption.replace(/\s+#appupdate\s*$/i, "") : null,
  };
});

export const getStories = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ username: z.string().max(24).optional() }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    let q = db.from("posts").select(POST_SELECT).eq("status", "published").eq("profiles.suspended", false).eq("kind", "story").gt("expires_at", new Date().toISOString());
    if (data.username) q = q.eq("profiles.username", data.username.toLowerCase());
    const { data: rows, error } = await q.order("created_at", { ascending: false }).limit(40);
    if (error) {
      logReadError("getStories", error);
      throw new Error("Couldn't load stories. Check the server logs for [WONTCHANGE] getStories.");
    }
    return toFeedPosts(rows ?? []);
  });

export const getTrendingTags = createServerFn({ method: "GET" }).handler(async () => {
  const db = await admin();
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await db.from("posts").select("hashtags").eq("status", "published").gte("created_at", since).limit(1000);
  if (error) logReadError("getTrendingTags", error);
  const counts = new Map<string, number>();
  for (const r of data ?? []) for (const t of r.hashtags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].filter(([tag]) => fineToFeature(tag)).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, count]) => ({ tag, count }));
});

export const getProfileVerificationLogo = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: profile } = await db.from("profiles").select("verified, suspended").eq("id", data.userId).maybeSingle();
    if (!profile?.verified || profile.suspended) return null;
    const badgeDb = db as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data: badge } = await badgeDb.from("wc63_verification_badges").select("storage_path, hidden").eq("user_id", data.userId).maybeSingle();
    if (badge?.hidden) return "basic";
    if (!badge?.storage_path) return null;
    const { data: signed } = await db.storage.from("media").createSignedUrl(badge.storage_path, 3600);
    return signed?.signedUrl ?? null;
  });

export const getProfileExtras = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ username: z.string().max(24) }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { signPath } = await import("./posts.server");
    const { data: p, error } = await db.from("profiles").select("id, background_path, music_path, music_title, music_status, suspended").eq("username", data.username.toLowerCase()).maybeSingle();
    if (error) {
      logReadError("getProfileExtras", error);
      return null;
    }
    if (!p) return null;

    // The selected staff color scheme is intentionally public on that member's profile.
    // Read it server-side so visitors do not need direct access to the staff settings table.
    const { data: savedAppearance, error: appearanceError } = await db
      .from("wc5_staff_appearance")
      .select("scheme_id, background, foreground, card, accent")
      .eq("user_id", p.id)
      .maybeSingle();
    if (appearanceError) logReadError("getProfileExtras appearance", appearanceError);
    const validHex = (value: unknown): value is string =>
      typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
    const appearance =
      savedAppearance &&
      validHex(savedAppearance.background) &&
      validHex(savedAppearance.foreground) &&
      validHex(savedAppearance.card) &&
      validHex(savedAppearance.accent)
        ? {
            scheme_id: savedAppearance.scheme_id,
            background: savedAppearance.background,
            foreground: savedAppearance.foreground,
            card: savedAppearance.card,
            accent: savedAppearance.accent,
          }
        : null;

    const linkDb = db as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data: linkRow } = await linkDb.from("wc66_profile_music_links").select("provider, url").eq("user_id", p.id).maybeSingle();
    const { parseMusicLink } = await import("./music-links");
    return {
      suspended: p.suspended,
      music_link: p.suspended ? null : parseMusicLink(String(linkRow?.url ?? "")),
      background_url: await signPath("avatars", p.background_path),
      music_url: p.music_status === "approved" ? await signPath("media", p.music_path) : null,
      music_title: p.music_title,
      appearance,
    };
  });

// ---------- Creating posts ----------

const createInput = z.object({
  kind: z.enum(["post", "story"]),
  caption: z.string().max(2200),
  mediaPath: ownPath,
  extraMediaPaths: z.array(z.string().min(1).max(300)).max(9).default([]),
  mediaType: z.enum(["image", "video"]).nullable(),
  musicPath: ownPath,
  musicTitle: z.string().max(100),
  trackId: z.string().uuid().optional(),
  musicLink: z.string().max(300).optional(),
  audience: z.enum(["public", "friends"]).default("public"),
});

export const CAROUSEL_PHOTO_LIMIT = 8 * 1024 * 1024;

async function carouselReviewImages(file: { dataUrl: string; size: number; type: string }, sheets = false) {
  if (!file.size || file.size > CAROUSEL_PHOTO_LIMIT) throw new Error("Each carousel photo must be 8 MB or smaller.");
  const bytes = Uint8Array.from(atob(file.dataUrl.slice(file.dataUrl.indexOf(",") + 1)), (byte) => byte.charCodeAt(0));
  if (file.type === "image/gif") {
    const { gifReviewFrames, gifReviewSheets } = await import("./notes-gif.server");
    return (sheets ? gifReviewSheets : gifReviewFrames)(bytes).map((frame) => {
      let binary = "";
      for (let i = 0; i < frame.length; i += 8192) {
        binary += String.fromCharCode(...frame.subarray(i, i + 8192));
      }
      return { kind: "image" as const, url: `data:image/png;base64,${btoa(binary)}` };
    });
  }
  const { isStaticNotePhoto } = await import("./notes-photo");
  const isStillWebP = file.type === "image/webp" &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP" &&
    (String.fromCharCode(...bytes.subarray(12, 16)) === "VP8 " ||
      String.fromCharCode(...bytes.subarray(12, 16)) === "VP8L" ||
      (String.fromCharCode(...bytes.subarray(12, 16)) === "VP8X" && bytes.length > 20 && !(bytes[20] & 2)));
  if (!isStillWebP && !isStaticNotePhoto(bytes, file.type, CAROUSEL_PHOTO_LIMIT)) {
    throw new Error("Use still JPG, PNG, WebP or a supported short GIF in a carousel.");
  }
  return [{ kind: "image" as const, url: file.dataUrl }];
}

export const createPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => createInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const db = await admin();
    const { moderate } = await import("./moderation.server");
    const { recordFlag, fileAsDataUrl } = await import("./posts.server");

    const { data: me } = await db.from("profiles").select("suspended").eq("id", userId).single();
    if (me?.suspended) return { ok: false as const, message: "Your account is paused while our safety team reviews it." };
    const carousel = data.extraMediaPaths.length > 0;
    const paths = [data.mediaPath, data.musicPath, ...data.extraMediaPaths].filter((path): path is string => !!path);
    if (paths.some((path) => !path.startsWith(`${userId}/`) || path.split("/").some((part) => part === "." || part === ".."))) throw new Error("Invalid file.");
    if (carousel && (!data.mediaPath || data.mediaType !== "image" || new Set(paths).size !== paths.length)) {
      return { ok: false as const, message: "A photo carousel needs distinct photos." };
    }
    if (!data.caption.trim() && !data.mediaPath) return { ok: false as const, message: "Add a photo, video or some words." };
    if (data.kind === "story" && !data.mediaPath) return { ok: false as const, message: "Stories need a photo or video." };
    if (data.audience === "friends" && (data.kind !== "story" || carousel)) return { ok: false as const, message: "Only a single-photo or video story can be shared with close friends." };

    const media: import("./moderation.server").MediaInput[] = [];
    const maxMediaBytes = 50 * 1024 * 1024;
    const maxMusicBytes = 20 * 1024 * 1024;

    if (data.mediaPath && data.mediaType) {
      const file = await fileAsDataUrl("media", data.mediaPath);
      if (file.size <= 0 || file.size > maxMediaBytes) {
        return { ok: false as const, message: "Photos and videos must be 50 MB or smaller." };
      }
      if (data.mediaType === "image") {
        if (carousel) media.push(...await carouselReviewImages(file));
        else media.push({ kind: "image", url: file.dataUrl });
      } else {
        media.push({
          kind: "video",
          dataUrl: file.dataUrl,
          filename: data.mediaPath.split("/").pop() ?? "video",
        });
      }
    }

    if (data.musicPath) {
      const file = await fileAsDataUrl("media", data.musicPath);
      if (file.size <= 0 || file.size > maxMusicBytes) {
        return { ok: false as const, message: "Music must be 20 MB or smaller." };
      }
      media.push({
        kind: "audio",
        dataUrl: file.dataUrl,
        filename: data.musicPath.split("/").pop() ?? "audio",
      });
    }

    const text = [data.caption, data.musicTitle ? `[SONG TITLE] ${data.musicTitle}` : ""].filter(Boolean).join("\n");
    // Photos fall back to the free Cloudflare reviewer when the main reviewer is unavailable; anything unclear still waits for a moderator.
    let v = await moderate(text, media, { requireMediaReview: carousel, workersImageReview: true, canBlur: true });
    if (carousel && v.allowed) {
      for (const path of data.extraMediaPaths) {
        const file = await fileAsDataUrl("media", path);
        const review = await moderate("", await carouselReviewImages(file), { requireMediaReview: true, workersImageReview: true, canBlur: true });
        v = { ...combine(v, review), needsReview: review.needsReview };
        if (!v.allowed) break;
      }
    }
    if (carousel && v.needsReview) {
      return { ok: false as const, message: "Could not review all carousel photos. Try again later." };
    }
    const blur = v.allowed && data.mediaPath ? v.blur : undefined;
    // Friends-only stories are stored as "friends", never "published", so no public read path can return them.
    const status = v.allowed ? (data.audience === "friends" ? "friends" : "published") : v.needsReview ? "pending" : "removed";
    const row = {
      user_id: userId,
      kind: data.kind,
      caption: data.caption,
      media_path: data.mediaPath,
      media_type: data.mediaType,
      music_path: data.musicPath,
      music_title: data.musicTitle,
      hashtags: extractHashtags(data.caption),
      // Waits out of sight until its blur is saved, so nobody sees it bare for a moment.
      status: blur ? "pending" : status,
      audience: data.audience,
      moderation_note: v.reason,
      expires_at: data.kind === "story" ? new Date(Date.now() + 24 * 3600 * 1000).toISOString() : null,
    };
    let postId: string;
    if (carousel) {
      const carouselDb = db as unknown as import("@supabase/supabase-js").SupabaseClient;
      const { data: id, error } = await carouselDb.rpc("wc_publish_carousel", { p_post: row, p_photos: data.extraMediaPaths });
      if (error || typeof id !== "string") throw new Error("Couldn't save your photo carousel.");
      postId = id;
    } else {
      const { data: saved, error } = await db.from("posts").insert(row).select("id").single();
      if (error) throw new Error("Couldn't save your post.");
      postId = saved.id;
    }

    if (blur) {
      const blurDb = db as unknown as import("@supabase/supabase-js").SupabaseClient;
      const marked = await blurDb.from("wc102_blurred").upsert({ post_id: postId, why: blur }, { onConflict: "post_id" });
      const shown = marked.error ? marked : await blurDb.from("posts").update({ status }).eq("id", postId);
      if (shown.error) return { ok: true as const, message: "Thanks! A moderator will check your post before it goes live." };
    }
    if (status === "removed") {
      await recordFlag(userId, data.kind, v, text, postId);
      // Never keep files that failed the safety check where they could be shared.
      if (v.severity !== "critical") {
        if (paths.length) await db.storage.from("media").remove(paths);
      }
      return { ok: false as const, message: blockedMessage(v) };
    }
    // A song from the shared library is linked after the post exists; a problem here never loses the post.
    let songNote = "";
    if (data.trackId && !data.musicPath) {
      const library = db as unknown as import("@supabase/supabase-js").SupabaseClient;
      const track = await library.from("wc3_tracks").select("id").eq("id", data.trackId).maybeSingle();
      const linked = track.data ? await library.from("wc3_post_music").upsert({ post_id: postId, track_id: data.trackId }, { onConflict: "post_id" }) : { error: true };
      if (linked.error) songNote = " The song couldn't be attached.";
    }
    // A SoundCloud or Spotify link is saved after the post exists; anything else is turned away, and a problem never loses the post.
    if (data.musicLink?.trim() && !data.musicPath && !data.trackId) {
      const parsedLink = parseMusicLink(data.musicLink);
      const link = parsedLink ? await resolveShortMusicLink(parsedLink) : null;
      const linkDb = db as unknown as import("@supabase/supabase-js").SupabaseClient;
      const saved = link ? await linkDb.from("wc65_post_music_links").upsert({ post_id: postId, provider: link.provider, url: link.url }, { onConflict: "post_id" }) : { error: true };
      if (saved.error) songNote = " The song link couldn't be attached.";
    }
    if (status === "pending") return { ok: true as const, message: "Thanks! A moderator will check your post before it goes live." + songNote };
    return { ok: true as const, message: (data.kind === "story" ? (data.audience === "friends" ? "Story shared with your close friends for 24 hours." : "Story posted for 24 hours.") : "Posted!") + songNote };
  });

export const deletePost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // RLS lets owners and moderators delete; anyone else deletes nothing.
    const { data: rows, error } = await context.supabase.from("posts").delete().eq("id", data.id).select("media_path, music_path");
    if (error || !rows?.length) throw new Error("You can't delete this post.");
    const paths = rows.flatMap((r) => [r.media_path, r.music_path]).filter((p): p is string => !!p);
    if (paths.length) {
      await (await admin()).storage.from("media").remove(paths);
      await (await import("./videos.server")).forgetVideos(paths);
    }
    return { ok: true };
  });

export const myPosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const { data } = await (await admin()).from("posts").select(POST_SELECT).eq("user_id", context.userId).neq("status", "removed").order("created_at", { ascending: false }).limit(100);
    return toFeedPosts(data ?? []);
  });

export const reportContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ postId: z.string().uuid().optional(), profileId: z.string().uuid().optional(), reason: z.string().min(1).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("reports").insert({
      reporter_id: context.userId,
      reason: data.reason,
      ...(data.postId ? { post_id: data.postId } : {}),
      ...(data.profileId ? { profile_id: data.profileId } : {}),
    });
    if (error) throw new Error("Couldn't send the report.");
    // Serious reports hide the post right away until a moderator looks.
    if (data.postId && /child|minor|kid|under ?18|underage|abuse|naked|nude|groom|without permission/i.test(data.reason)) {
      await (await admin()).from("posts").update({ status: "pending" }).eq("id", data.postId);
    }
    return { ok: true };
  });

// ---------- Profile ----------

export const saveProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        username: z.string().regex(/^[a-z0-9_]{3,24}$/),
        display_name: z.string().max(50),
        bio: z.string().max(280),
        theme_bg: hex,
        theme_fg: hex,
        theme_accent: hex,
        theme_card: hex,
        avatarPath: ownPath.optional(),
        backgroundPath: ownPath.optional(),
        musicPath: ownPath.optional(),
        music_title: z.string().max(100),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const db = await admin();
    const { moderate } = await import("./moderation.server");
    const { recordFlag, fileAsDataUrl } = await import("./posts.server");
    for (const p of [data.avatarPath, data.backgroundPath, data.musicPath]) if (p && !p.startsWith(`${userId}/`)) throw new Error("Invalid file.");

    const media: import("./moderation.server").MediaInput[] = [];
    let canUseImageFallback = true;
    for (const path of [data.avatarPath, data.backgroundPath]) {
      if (!path) continue;
      const file = await fileAsDataUrl("avatars", path);
      try {
        media.push(...await carouselReviewImages(file, true));
      } catch {
        // Keep the primary reviewer available for formats the still-image reviewer can't safely inspect.
        canUseImageFallback = false;
        media.push({ kind: "image", url: file.dataUrl });
      }
    }
    if (data.musicPath) {
      const f = await fileAsDataUrl("media", data.musicPath);
      if (f.size > 20 * 1024 * 1024) return { ok: false as const, message: "Songs must be under 20 MB." };
      media.push({ kind: "audio", dataUrl: f.dataUrl, filename: "song" });
    }
    const text = [`[USERNAME] ${data.username}`, `[DISPLAY NAME] ${data.display_name}`, `[BIO] ${data.bio}`, `[SONG TITLE] ${data.music_title}`].join("\n");
    let v = await moderate(text, media, { workersImageReview: canUseImageFallback });
    // The checker is down or out of its free daily allowance: save everything else, and let a mod look at the pictures.
    const held: ("avatar" | "background")[] = [];
    if (!v.allowed && v.needsReview && (data.avatarPath || data.backgroundPath)) {
      const rest = await moderate(text, media.filter((m) => m.kind !== "image"));
      if (rest.allowed || !rest.needsReview || data.musicPath) {
        v = rest;
        if (data.avatarPath) held.push("avatar");
        if (data.backgroundPath) held.push("background");
      }
    }
    if (!v.allowed && !v.needsReview) {
      await recordFlag(userId, "profile", v, text);
      return { ok: false as const, message: blockedMessage(v) };
    }
    if (!v.allowed && v.needsReview && !data.musicPath) return { ok: false as const, message: "We couldn't safety-check that right now. Please try again." };

    const { error } = await db
      .from("profiles")
      .update({
        username: data.username,
        display_name: data.display_name,
        bio: data.bio,
        theme_bg: data.theme_bg,
        theme_fg: data.theme_fg,
        theme_accent: data.theme_accent,
        theme_card: data.theme_card,
        music_title: data.music_title,
        ...(data.avatarPath !== undefined && !held.includes("avatar") ? { avatar_url: data.avatarPath } : {}),
        ...(data.backgroundPath !== undefined && !held.includes("background") ? { background_path: data.backgroundPath } : {}),
        ...(data.musicPath !== undefined
          ? { music_path: data.musicPath, music_status: data.musicPath ? (v.allowed ? "approved" : "pending") : "none" }
          : {}),
      })
      .eq("id", userId);
    if (error) return { ok: false as const, message: error.code === "23505" ? "That username is taken." : "Couldn't save your profile." };
    const { dropHeld, holdPicture } = await import("./held-pictures.server");
    for (const [slot, path] of [["avatar", data.avatarPath], ["background", data.backgroundPath]] as const) {
      if (path === undefined) continue;
      if (path && held.includes(slot)) await holdPicture(userId, slot, path);
      else await dropHeld(userId, slot);
    }
    const waits = [held.length ? `Your new ${held.map((s) => (s === "avatar" ? "profile picture" : "background")).join(" and ")} will show up once a mod takes a quick look.` : "", v.allowed ? "" : "Your song will play once a moderator checks it."].filter(Boolean);
    return { ok: true as const, message: ["Saved.", ...waits].join(" "), held };
  });

// ---------- Moderators ----------

export const getModQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertStaff, POST_SELECT, toFeedPosts, signPath } = await import("./posts.server");
    await assertStaff(context.userId);
    const db = await admin();
    const { HELD, heldPictures } = await import("./held-pictures.server");
    const [pending, flags, reports, songs, pictures] = await Promise.all([
      db.from("posts").select(POST_SELECT).eq("status", "pending").order("created_at").limit(50),
      db.from("moderation_flags").select("id, user_id, source, categories, severity, reason, excerpt, created_at").eq("resolved", false).not("source", "like", `${HELD}%`).order("created_at", { ascending: false }).limit(100),
      db.from("reports").select("id, post_id, profile_id, reason, created_at").eq("resolved", false).order("created_at", { ascending: false }).limit(100),
      db.from("profiles").select("id, username, music_path, music_title").eq("music_status", "pending").limit(50),
      heldPictures(),
    ]);
    const ids = [...new Set((flags.data ?? []).map((f) => f.user_id).filter((x): x is string => !!x))];
    const { data: people } = ids.length ? await db.from("profiles").select("id, username, suspended").in("id", ids) : { data: [] };
    return {
      pending: await toFeedPosts(pending.data ?? []),
      flags: (flags.data ?? []).map((f) => ({ ...f, person: (people ?? []).find((p) => p.id === f.user_id) ?? null })),
      reports: reports.data ?? [],
      pictures,
      songs: await Promise.all((songs.data ?? []).map(async (s) => ({ id: s.id, username: s.username, title: s.music_title, url: await signPath("media", s.music_path) }))),
    };
  });

export const modAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        action: z.enum(["approve_post", "remove_post", "resolve_flag", "resolve_report", "suspend", "unsuspend", "verify", "unverify", "approve_song", "reject_song", "approve_picture", "reject_picture"]),
        id: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { assertStaff } = await import("./posts.server");
    await assertStaff(context.userId);
    const db = await admin();
    const id = data.id;
    const log = db as unknown as import("@supabase/supabase-js").SupabaseClient;
    if (data.action === "suspend" || data.action === "unsuspend") {
      const may = await log.rpc("wc92_may_act", { p_actor: context.userId, p_target: id });
      if (may.error || may.data !== true) throw new Error("You can only pause people below you.");
    }
    switch (data.action) {
      case "approve_post": await db.from("posts").update({ status: "published" }).eq("id", id); break;
      case "remove_post": await db.from("posts").update({ status: "removed" }).eq("id", id); break;
      case "resolve_flag": await db.from("moderation_flags").update({ resolved: true }).eq("id", id); break;
      case "resolve_report": await db.from("reports").update({ resolved: true }).eq("id", id); break;
      case "suspend": await db.from("profiles").update({ suspended: true }).eq("id", id); break;
      case "unsuspend": await db.from("profiles").update({ suspended: false }).eq("id", id); break;
      case "verify": await db.from("profiles").update({ verified: true }).eq("id", id); break;
      case "unverify": await db.from("profiles").update({ verified: false }).eq("id", id); break;
      case "approve_song": await db.from("profiles").update({ music_status: "approved" }).eq("id", id); break;
      case "approve_picture": case "reject_picture": await (await import("./held-pictures.server")).answerHeld(id, data.action === "approve_picture"); break;
      case "reject_song": {
        const { data: song } = await db.from("profiles").update({ music_status: "removed" }).eq("id", id).select("music_path").maybeSingle();
        // Take it out of their saved eras too, so it can't come back that way.
        if (song?.music_path) await (db as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("wc68_drop_song", { p_user: id, p_path: song.music_path });
        break;
      }
    }
    // A log that can't be written shouldn't undo what was done.
    await log.rpc("wc92_did", { p_actor: context.userId, p_action: data.action.endsWith("_picture") ? "resolve_flag" : data.action, p_id: id }).then(undefined, () => undefined);
    return { ok: true };
  });

// ---------- Roles (admins only): "co-owner" = admin, "moderator" = moderator ----------

export const getRoles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertStaff } = await import("./posts.server");
    await assertStaff(context.userId);
    const { data } = await (await admin()).from("user_roles").select("user_id, role").in("role", ["admin", "moderator"]);
    return data ?? [];
  });

export const setRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), role: z.enum(["admin", "moderator", "none"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { data: me } = await db.from("user_roles").select("role").eq("user_id", context.userId).eq("role", "admin");
    if (!me?.length) throw new Error("Only co-owners can change roles.");
    if (data.userId === context.userId) throw new Error("You can't change your own role.");
    const log = db as unknown as import("@supabase/supabase-js").SupabaseClient;
    const may = await log.rpc("wc92_may_act", { p_actor: context.userId, p_target: data.userId });
    if (may.error || may.data !== true) throw new Error("You can only change the role of people below you.");
    await db.from("user_roles").delete().eq("user_id", data.userId).in("role", ["admin", "moderator"]);
    if (data.role !== "none") await db.from("user_roles").insert({ user_id: data.userId, role: data.role });
    await log.rpc("wc92_add", { p_actor: context.userId, p_action: `role_${data.role}`, p_about: data.userId, p_detail: "" }).then(undefined, () => undefined);
    return { ok: true };
  });
