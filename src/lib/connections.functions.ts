import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseHandle, SERVICE_INFO, SERVICES, type Connection } from "./connections";
import { blockedMessage } from "./moderation";

async function rpc(fn: string, args: Record<string, unknown>, fallback: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as unknown;
}

/** The database decides which ones this person may see. */
export const getConnections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ownerId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => (await rpc("wc74_connections", { p_user: context.userId, p_owner: data.ownerId }, "Couldn't load connections.")) as Connection[]);

/** An empty link takes the connection off. */
export const saveConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ service: z.enum(SERVICES), link: z.string().trim().max(300), audience: z.enum(["friends", "everyone"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const handle = data.link ? parseHandle(data.service, data.link) : null;
    if (data.link && !handle) throw new Error(`That doesn't look like a ${SERVICE_INFO[data.service].name} profile.`);
    // Spotify's part is a code nobody sees, so there are no words to check.
    if (handle && data.service !== "spotify") {
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(handle);
      if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    }
    await rpc("wc74_connect", { p_user: context.userId, p_service: data.service, p_handle: handle, p_audience: data.audience }, "Couldn't save that. Try again.");
    return { ok: true as const };
  });
