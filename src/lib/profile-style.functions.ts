import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

const styleInput = z.object({
  mood: z.string().trim().max(40).nullable(),
  playing: z.string().trim().max(80).nullable(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  layout: z.enum(["grid", "list"]),
});

/**
 * Mood and "now playing" are public text on a profile, so they are safety-checked first and held back
 * (fail closed) if the check blocks them, wants a person to look, or cannot run. The database function then
 * saves them for the signed-in user only.
 */
export const saveProfileStyle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => styleInput.parse(input))
  .handler(async ({ data, context }) => {
    const text = [data.mood, data.playing].filter(Boolean).join("\n");
    if (text) {
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(text);
      if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    }
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.rpc("wc65_set_profile_style", { p_mood: data.mood, p_playing: data.playing, p_accent: data.accent, p_layout: data.layout });
    if (r.error) throw new Error(r.error.message || "Could not save your profile style.");
    return { ok: true as const };
  });
