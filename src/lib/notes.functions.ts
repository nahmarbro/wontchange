import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isNoteActive, noteDraft, noteExpiry } from "./notes-model";
import { isStaticNotePhoto, NOTE_PHOTO_BUCKET, NOTE_PHOTO_MAX_BYTES } from "./notes-photo";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
const musicProfileFields = "suspended,music_path,music_title,music_status";

type MusicProfile = {
  suspended: boolean;
  music_path: string | null;
  music_title: string;
  music_status: string;
};

function attachedSongTitle(ownerId: string, path: string | null, profile: MusicProfile | null) {
  return path?.startsWith(ownerId + "/") && profile && !profile.suspended &&
    profile.music_status === "approved" && profile.music_path === path
    ? profile.music_title || "Profile song"
    : null;
}

/** Titles for notes that use a song from the shared music library (looked up separately so a missing track never hides the note). */
async function libraryTitles(db: SupabaseClient, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === "string"))];
  const titles = new Map<string, string>();
  if (!wanted.length) return titles;
  const found = await db.from("wc3_tracks").select("id,title,artist").in("id", wanted);
  for (const t of found.data ?? []) titles.set(t.id as string, [t.title, t.artist].filter(Boolean).join(" — "));
  return titles;
}

function belongsToNoteOwner(path: string, ownerId: string) {
  return path.startsWith(ownerId + "/") && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|gif)$/.test(path);
}

function dataUrl(bytes: Uint8Array, mime: string) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function readPhotoForReview(db: SupabaseClient, path: string) {
  const { data, error } = await db.storage.from(NOTE_PHOTO_BUCKET).download(path);
  if (error || !data || data.size > NOTE_PHOTO_MAX_BYTES) throw new Error("Could not read this note attachment.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (data.type === "image/gif" && path.endsWith(".gif")) {
    const { gifReviewFrames } = await import("./notes-gif.server");
    let frames: Uint8Array[];
    try {
      frames = gifReviewFrames(bytes);
    } catch {
      throw new Error("Choose a GIF with up to 16 frames, at most 512 pixels per side and under 2 MB.");
    }
    return frames.map((frame) => ({ kind: "image" as const, url: dataUrl(frame, "image/png") }));
  }
  if (!isStaticNotePhoto(bytes, data.type)) throw new Error("Choose a still JPG or PNG, or a supported GIF under 2 MB.");
  return [{ kind: "image" as const, url: dataUrl(bytes, data.type) }];
}

async function notePhotoUrl(db: SupabaseClient, ownerId: string, path: string | null, expiresAt: string) {
  const seconds = Math.min(60, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000));
  if (!path || !belongsToNoteOwner(path, ownerId) || !Number.isFinite(seconds) || seconds < 1) return null;
  const { data, error } = await db.storage.from(NOTE_PHOTO_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data?.signedUrl ?? null;
}

import { parseMusicLink, resolveShortMusicLink } from "./music-links";

export const publishInboxNote = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => noteDraft.parse(input))
  .handler(async ({data,context}) => {
    const db = await admin();
    const profile = await db.from("profiles").select(musicProfileFields).eq("id",context.userId).single();
    if (profile.error || !profile.data || profile.data.suspended) throw new Error("An active profile is required.");
    let trackId: string | null = null;
    if (data.trackId) {
      const track = await db.from("wc3_tracks").select("id").eq("id", data.trackId).maybeSingle();
      if (track.error || !track.data) throw new Error("That song is no longer in the music library.");
      trackId = data.trackId;
    }
    // A library song replaces the profile song; a note carries one song at most.
    const musicPath = !trackId && data.includeMusic ? profile.data.music_path as string | null : null;
    if (!trackId && data.includeMusic && !attachedSongTitle(context.userId, musicPath, profile.data as MusicProfile)) {
      throw new Error("Choose an approved profile song before adding it to a note.");
    }
    const previous = await db.from("wc_inbox_notes").select("photo_path,expires_at")
      .eq("user_id", context.userId).maybeSingle();
    if (previous.error) throw new Error("Could not load the existing note.");
    const currentPhoto = previous.data?.photo_path as string | null | undefined;
    const photoPath = data.photoPath ?? (data.keepPhoto && previous.data && isNoteActive(previous.data.expires_at) ? currentPhoto : null) ?? null;
    if (photoPath && !belongsToNoteOwner(photoPath, context.userId)) throw new Error("This photo does not belong to your note.");
    const media = data.photoPath ? await readPhotoForReview(db, data.photoPath) : [];
    const { moderate } = await import("./moderation.server");
    const reviewText = media.length > 1 ? `${data.text}\nReview every animation frame below.` : data.text;
    const verdict = await moderate(reviewText, media, { requireMediaReview: Boolean(photoPath) });
    if (verdict.needsReview) throw new Error("Safety review could not be completed. Your note was not published. Please try again.");
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    // A SoundCloud or Spotify link stands in for a song; it is only kept when no other song is attached.
    let musicLink: string | null = null;
    if (data.musicLink?.trim()) {
      const parsed = parseMusicLink(data.musicLink);
      if (!parsed) throw new Error("That isn't a SoundCloud or Spotify song link.");
      if (!trackId && !musicPath) musicLink = (await resolveShortMusicLink(parsed)).url;
    }
    const now = Date.now();
    const result = await db.from("wc_inbox_notes").upsert({
      user_id:context.userId, body:data.text, audience:data.audience,
      created_at:new Date(now).toISOString(), expires_at:noteExpiry(now), music_path:musicPath, track_id:trackId, music_link:musicLink, photo_path:photoPath,
    });
    if (result.error) throw new Error("Could not save your note.");
    return {ok:true};
  });
export const getOwnInboxNote = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const result = await db.from("wc_inbox_notes").select(`body,audience,expires_at,music_path,track_id,music_link,photo_path,profiles!inner(${musicProfileFields})`)
      .eq("user_id",context.userId).gt("expires_at",new Date().toISOString()).maybeSingle();
    if (result.error) throw new Error("Could not load your note.");
    if (!result.data) return null;
    const { body, audience, expires_at, music_path, track_id, music_link, photo_path, profiles } = result.data;
    const profile = Array.isArray(profiles) ? profiles[0] : profiles;
    const library = await libraryTitles(db, [track_id as string | null]);
    return {
      body: body as string,
      audience: audience as string,
      expires_at: expires_at as string,
      song_title: (track_id ? library.get(track_id as string) ?? null : null) ?? attachedSongTitle(context.userId, music_path, profile),
      photo_url: await notePhotoUrl(db, context.userId, photo_path, expires_at),
      has_photo: Boolean(photo_path),
      music_link: parseMusicLink(String(music_link ?? "")),
    };
  });

export const deleteOwnInboxNote = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const result = await db.from("wc_inbox_notes").delete().eq("user_id",context.userId);
    if (result.error) throw new Error("Could not remove your note.");
    return {ok:true};
  });

async function contactIds(db: SupabaseClient, id: string) {
  const [me, outgoing, incoming, blocks] = await Promise.all([
    db.from("profiles").select("suspended").eq("id",id).single(),
    db.from("user_follows").select("following_id").eq("follower_id",id),
    db.from("user_follows").select("follower_id").eq("following_id",id),
    db.from("wc3_blocks").select("blocker_id,blocked_id").or(`blocker_id.eq.${id},blocked_id.eq.${id}`),
  ]);
  if (me.error || !me.data || me.data.suspended || outgoing.error || incoming.error || blocks.error) throw new Error("Could not load shared notes.");
  const followers = new Set((incoming.data ?? []).map(x=>x.follower_id));
  const excluded = new Set((blocks.data ?? []).flatMap(x=>[x.blocker_id,x.blocked_id]).filter(x=>x!==id));
  const ids = (outgoing.data ?? []).map(x=>x.following_id).filter(x=>x!==id && followers.has(x) && !excluded.has(x));
  return ids;
}

async function noteAvatarUrl(db: SupabaseClient, path: unknown) {
  if (typeof path !== "string" || !path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const { data, error } = await db.storage.from("avatars").createSignedUrl(path, 3600);
  return error ? null : data?.signedUrl ?? null;
}

export const getContactInboxNotes = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const ids = await contactIds(db, context.userId);
    if (!ids.length) return [];
    const result = await db.from("wc_inbox_notes").select(`user_id,body,expires_at,music_path,track_id,music_link,photo_path,profiles!inner(username,avatar_url,${musicProfileFields})`)
      .in("user_id",ids).eq("audience","contacts").eq("profiles.suspended",false)
      .gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100);
    if (result.error) throw new Error("Could not load shared notes.");
    const library = await libraryTitles(db, (result.data ?? []).map((row) => row.track_id as string | null));
    return Promise.all((result.data ?? []).map(async (row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {user_id:row.user_id as string,body:row.body as string,expires_at:row.expires_at as string,username:String(profile?.username ?? "Member"),avatar_url:await noteAvatarUrl(db, profile?.avatar_url),song_title:(row.track_id ? library.get(row.track_id as string) ?? null : null) ?? attachedSongTitle(row.user_id, row.music_path, profile),photo_url:await notePhotoUrl(db, row.user_id, row.photo_path, row.expires_at),music_link:parseMusicLink(String(row.music_link ?? ""))};
    }));
  });

export const getInboxNoteSong = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ ownerId: z.uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { ownerId } = data;
    const own = ownerId === context.userId;
    if (!own && !(await contactIds(db, context.userId)).includes(ownerId)) return null;

    let note = db.from("wc_inbox_notes")
      .select(`expires_at,music_path,track_id,profiles!inner(${musicProfileFields})`)
      .eq("user_id", ownerId)
      .gt("expires_at", new Date().toISOString());
    if (!own) note = note.eq("audience", "contacts");
    const { data: row, error } = await note.maybeSingle();
    if (error || !row || !isNoteActive(row.expires_at)) return null;

    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const path = row.music_path as string | null;
    const ttl = Math.min(90, Math.floor((Date.parse(row.expires_at) - Date.now()) / 1000));
    if (row.track_id) {
      if (ttl < 1 || profile?.suspended) return null;
      const track = await db.from("wc3_tracks").select("storage_path").eq("id", row.track_id).maybeSingle();
      if (track.error || !track.data?.storage_path) return null;
      const librarySigned = await db.storage.from("wc3-music").createSignedUrl(track.data.storage_path as string, ttl);
      return librarySigned.error ? null : librarySigned.data?.signedUrl ?? null;
    }
    if (!path || !attachedSongTitle(ownerId, path, profile)) return null;
    if (ttl < 1) return null;
    const signed = await db.storage.from("media").createSignedUrl(path, ttl);
    return signed.error ? null : signed.data?.signedUrl ?? null;
  });
