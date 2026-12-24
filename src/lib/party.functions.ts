import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { rpc } from "./realtime.server";

/** A question for whoever is in the hot seat. */
export const askHotSeat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ liveId: z.string().uuid(), body: z.string().trim().min(1).max(140) }).parse(d))
  .handler(async ({ data, context }) => {
    const ask = (body: string | null) => rpc("wc96_ask", { p_user: context.userId, p_live: data.liveId, p_body: body }, "Couldn't send that. Try again.");
    // Cheap check first: no safety review for a question that can't go in anyway.
    await ask(null);
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.body);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    await ask(data.body);
    return { ok: true as const };
  });
