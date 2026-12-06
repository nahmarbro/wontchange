import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { noteDraft, noteExpiry } from "./notes-model";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
export const publishInboxNote = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => noteDraft.parse(input))
  .handler(async ({data,context}) => {
    const db = await admin();
    const profile = await db.from("profiles").select("suspended").eq("id",context.userId).single();
    if (profile.error || !profile.data || profile.data.suspended) throw new Error("An active profile is required.");
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.text, []);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const now = Date.now();
    const result = await db.from("wc_inbox_notes").upsert({
      user_id:context.userId, body:data.text, audience:data.audience,
      created_at:new Date(now).toISOString(), expires_at:noteExpiry(now),
    });
    if (result.error) throw new Error("Could not save your note.");
    return {ok:true};
  });
export const getOwnInboxNote = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const result = await db.from("wc_inbox_notes").select("body,audience,expires_at")
      .eq("user_id",context.userId).gt("expires_at",new Date().toISOString()).maybeSingle();
    if (result.error) throw new Error("Could not load your note.");
    return result.data as {body:string;audience:string;expires_at:string}|null;
  });

export const deleteOwnInboxNote = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const result = await db.from("wc_inbox_notes").delete().eq("user_id",context.userId);
    if (result.error) throw new Error("Could not remove your note.");
    return {ok:true};
  });

export const getContactInboxNotes = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const db = await admin();
    const id = context.userId;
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
    if (!ids.length) return [];
    const result = await db.from("wc_inbox_notes").select("user_id,body,expires_at,profiles!inner(username,suspended)")
      .in("user_id",ids).eq("audience","contacts").eq("profiles.suspended",false)
      .gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100);
    if (result.error) throw new Error("Could not load shared notes.");
    return (result.data ?? []).map(row=>{
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {user_id:row.user_id as string,body:row.body as string,expires_at:row.expires_at as string,username:String(profile?.username ?? "Member")};
    });
  });
