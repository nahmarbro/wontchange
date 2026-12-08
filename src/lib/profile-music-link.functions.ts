import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseMusicLink, resolveShortMusicLink } from "./music-links";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Sets (or clears) the SoundCloud / Spotify song shown on your own profile. Only links from those two sites are kept. */
export const saveProfileMusicLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ url: z.string().max(300).nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    if (!data.url?.trim()) {
      const r = await db.from("wc66_profile_music_links").delete().eq("user_id", context.userId);
      if (r.error) throw new Error("Could not remove your profile song link.");
      return { ok: true as const, link: null };
    }
    const parsed = parseMusicLink(data.url);
    if (!parsed) throw new Error("That isn't a SoundCloud or Spotify song link.");
    const { data: me } = await db.from("profiles").select("suspended").eq("id", context.userId).maybeSingle();
    if (!me || me.suspended) throw new Error("An active profile is required.");
    const link = await resolveShortMusicLink(parsed);
    const r = await db.from("wc66_profile_music_links").upsert({ user_id: context.userId, provider: link.provider, url: link.url, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (r.error) throw new Error("Could not save your profile song link.");
    return { ok: true as const, link };
  });
