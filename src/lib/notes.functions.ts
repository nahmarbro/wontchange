import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isNoteActive, noteDraft, noteExpiry } from "./notes-model";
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

export const publishInboxNote = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => noteDraft.parse(input))
  .handler(async ({data,context}) => {
    const db = await admin();
    const profile = await db.from("profiles").select(musicProfileFields).eq("id",context.userId).single();
    if (profile.error || !profile.data || profile.data.suspended) throw new Error("An active profile is required.");
    const musicPath = data.includeMusic ? profile.data.music_path as string | null : null;
    if (data.includeMusic && !attachedSongTitle(context.userId, musicPath, profile.data as MusicProfile)) {
      throw new Error("Choose an approved profile song before adding it to a note.");
    }
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.text, []);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const now = Date.now();
    const result = await db.from("wc_inbox_notes").upsert({
      user_id:context.userId, body:data.text, audience:data.audience,
      created_at:new Date(now).toISOString(), expires_at:noteExpiry(now), music_path:musicPath,
    });
    if (result.error) throw new Error("Could not save your note.");
    return {ok:true};
  });
export const getOwnInboxNote = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const result = await db.from("wc_inbox_notes").select(`body,audience,expires_at,music_path,profiles!inner(${musicProfileFields})`)
      .eq("user_id",context.userId).gt("expires_at",new Date().toISOString()).maybeSingle();
    if (result.error) throw new Error("Could not load your note.");
    if (!result.data) return null;
    const { body, audience, expires_at, music_path, profiles } = result.data;
    const profile = Array.isArray(profiles) ? profiles[0] : profiles;
    return {
      body: body as string,
      audience: audience as string,
      expires_at: expires_at as string,
      song_title: attachedSongTitle(context.userId, music_path, profile),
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

export const getContactInboxNotes = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const ids = await contactIds(db, context.userId);
    if (!ids.length) return [];
    const result = await db.from("wc_inbox_notes").select(`user_id,body,expires_at,music_path,profiles!inner(username,${musicProfileFields})`)
      .in("user_id",ids).eq("audience","contacts").eq("profiles.suspended",false)
      .gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100);
    if (result.error) throw new Error("Could not load shared notes.");
    return (result.data ?? []).map(row=>{
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {user_id:row.user_id as string,body:row.body as string,expires_at:row.expires_at as string,username:String(profile?.username ?? "Member"),song_title:attachedSongTitle(row.user_id, row.music_path, profile)};
    });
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
      .select(`expires_at,music_path,profiles!inner(${musicProfileFields})`)
      .eq("user_id", ownerId)
      .gt("expires_at", new Date().toISOString());
    if (!own) note = note.eq("audience", "contacts");
    const { data: row, error } = await note.maybeSingle();
    if (error || !row || !isNoteActive(row.expires_at)) return null;

    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const path = row.music_path as string | null;
    if (!path || !attachedSongTitle(ownerId, path, profile)) return null;
    const ttl = Math.min(90, Math.floor((Date.parse(row.expires_at) - Date.now()) / 1000));
    if (ttl < 1) return null;
    const signed = await db.storage.from("media").createSignedUrl(path, ttl);
    return signed.error ? null : signed.data?.signedUrl ?? null;
  });
