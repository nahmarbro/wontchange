import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/**
 * Changes only the colors on your own profile. Members with their own scheme from My colors show that one on their
 * profile, so it changes too. `buttons` is the accent from "Edit status & theme", which would sit on top of a new theme.
 */
export const saveTheme = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ bg: hex, fg: hex, accent: hex, card: hex, buttons: hex.nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
    const me = await db.from("profiles").select("suspended").eq("id", context.userId).maybeSingle();
    if (me.error || !me.data || me.data.suspended) throw new Error("Couldn't change your theme. Try again.");
    const done = await Promise.all([
      db.from("profiles").update({ theme_bg: data.bg, theme_fg: data.fg, theme_accent: data.accent, theme_card: data.card }).eq("id", context.userId),
      db.from("wc5_staff_appearance").update({ scheme_id: "custom", background: data.bg, foreground: data.fg, accent: data.accent, card: data.card }).eq("user_id", context.userId),
      db.from("wc65_profile_style").update({ accent: data.buttons }).eq("user_id", context.userId),
    ]);
    if (done.some((r) => r.error)) throw new Error("Couldn't change your theme. Try again.");
    return { ok: true as const };
  });
