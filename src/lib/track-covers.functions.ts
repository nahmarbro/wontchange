import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { COVER_BUCKET, COVER_MAX_TEXT } from "./track-covers";
import { fromBase64 } from "./wav";

const JPEG = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/;
const song = z.object({ trackId: z.string().uuid() });

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
/** The person who added the song, or the people who run the app. */
async function mayChange(db: SupabaseClient, trackId: string, userId: string, what = "change its cover") {
  const [track, profile] = await Promise.all([
    db.from("wc3_tracks").select("title, uploader_id").eq("id", trackId).maybeSingle(),
    db.from("profiles").select("suspended").eq("id", userId).maybeSingle(),
  ]);
  if (track.error || profile.error) throw new Error("That didn't work. Try again.");
  if (!profile.data || profile.data.suspended) throw new Error("Your account can't do that right now.");
  if (!track.data) throw new Error("That song isn't in the library anymore.");
  if (track.data.uploader_id !== userId) {
    const boss = await db.rpc("wc70_is_owner", { p_user: userId });
    if (boss.error || boss.data !== true) throw new Error(`Only the person who added this song can ${what}.`);
  }
  return track.data.title as string;
}
const oldPath = async (db: SupabaseClient, trackId: string) => (await db.from("wc85_track_covers").select("path").eq("track_id", trackId).maybeSingle()).data?.path as string | undefined;

export const setTrackCover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => song.extend({ picture: z.string().max(COVER_MAX_TEXT).regex(JPEG) }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const title = await mayChange(db, data.trackId, context.userId);
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(`Album cover picture for the song "${title}".`, [{ kind: "image", url: data.picture }], { requireMediaReview: true, workersImageReview: true });
    if (verdict.needsReview) throw new Error("The cover couldn't be safety-checked, so it wasn't saved. Try again.");
    if (!verdict.allowed) throw new Error(blockedMessage(verdict));
    // The server saves the very picture it checked. A new name each time, so nobody keeps seeing the old one.
    const files = db.storage.from(COVER_BUCKET), path = `${context.userId}/${crypto.randomUUID()}.jpg`, before = await oldPath(db, data.trackId);
    const sent = await files.upload(path, fromBase64(data.picture.slice(data.picture.indexOf(",") + 1)), { contentType: "image/jpeg", cacheControl: "31536000" });
    if (sent.error) throw new Error("Couldn't save the cover. Try again.");
    const saved = await db.from("wc85_track_covers").upsert({ track_id: data.trackId, path, added_by: context.userId, updated_at: new Date().toISOString() }, { onConflict: "track_id" });
    if (saved.error) { await files.remove([path]).catch(() => undefined); throw new Error("Couldn't save the cover. Try again."); }
    if (before) await files.remove([before]).catch(() => undefined);
    return { ok: true as const };
  });

/** Takes a song out of the library for good: the person who added it, or the people who run the app. */
export const removeTrack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => song.parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    await mayChange(db, data.trackId, context.userId, "take it down");
    const cover = await oldPath(db, data.trackId);
    const gone = await db.from("wc3_tracks").delete().eq("id", data.trackId).select("storage_path").maybeSingle();
    if (gone.error || !gone.data) throw new Error("Couldn't take that song down. Try again.");
    await db.storage.from("wc3-music").remove([gone.data.storage_path as string]).catch(() => undefined);
    if (cover) await db.storage.from(COVER_BUCKET).remove([cover]).catch(() => undefined);
    return { ok: true as const };
  });

export const removeTrackCover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => song.parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    await mayChange(db, data.trackId, context.userId);
    const before = await oldPath(db, data.trackId);
    const gone = await db.from("wc85_track_covers").delete().eq("track_id", data.trackId);
    if (gone.error) throw new Error("Couldn't remove the cover. Try again.");
    if (before) await db.storage.from(COVER_BUCKET).remove([before]).catch(() => undefined);
    return { ok: true as const };
  });
