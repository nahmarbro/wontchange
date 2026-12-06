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
    // Until contact and block checks are implemented, fail closed.
    if (data.audience !== "self") throw new Error("Contact sharing is not available yet.");
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.text, []);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const now = Date.now();
    const result = await db.from("wc_inbox_notes").upsert({
      user_id:context.userId, body:data.text, audience:"self",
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
