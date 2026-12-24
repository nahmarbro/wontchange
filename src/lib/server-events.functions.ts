import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { parseMusicLink } from "./music-links";

async function rpc(fn: string, args: Record<string, unknown>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  // P0001 is a message written for people in server-events.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Couldn't plan that. Try again.");
}

export const planServerEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ server: z.string().uuid(), title: z.string().trim().min(1).max(60), kind: z.enum(["live", "party"]), song: z.string().trim().max(300), at: z.string().datetime() }).parse(d))
  .handler(async ({ data, context }) => {
    const song = data.kind === "party" && data.song ? parseMusicLink(data.song) : null;
    if (data.kind === "party" && data.song && !song) throw new Error("That isn't a SoundCloud or Spotify song link.");
    await rpc("wc95_may_plan", { p_user: context.userId, p_server: data.server, p_at: data.at });
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.title);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    await rpc("wc95_event_add", { p_user: context.userId, p_server: data.server, p_title: data.title, p_kind: data.kind, p_song: song?.url ?? null, p_at: data.at });
    return { ok: true as const };
  });
