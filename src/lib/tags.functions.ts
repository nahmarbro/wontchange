import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { soundsLikeStaff } from "./tags";

/** A member changing what their own tag says. The database only takes words from here, so they always go through the safety check. */
export const saveMyTagWords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tag: z.string().trim().min(1).max(12) }).parse(d))
  .handler(async ({ data, context }) => {
    if (soundsLikeStaff(data.tag)) throw new Error("That one is only for staff. Try something else.");
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.tag);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
    const r = await db.rpc("wc93_my_words", { p_user: context.userId, p_tag: data.tag });
    if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Couldn't save that. Try again.");
    return { ok: true as const };
  });
