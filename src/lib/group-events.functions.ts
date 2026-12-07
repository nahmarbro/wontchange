import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

const eventInput = z.object({
  chatId: z.string().uuid(),
  title: z.string().trim().min(1).max(80),
  place: z.string().trim().max(80).optional(),
  startsAt: z.string().datetime(),
});

/**
 * Event wording is shown to a whole group, so it is safety-checked first and the event is held back
 * (fail closed) if the check blocks it, wants a person to look, or cannot run. The database function
 * then re-checks membership, the group type, the date and the limits as the signed-in user.
 */
export const createEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => eventInput.parse(input))
  .handler(async ({ data, context }) => {
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate([data.title, data.place ?? ""].join("\n"));
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const db = context.supabase as unknown as SupabaseClient;
    const made = await db.rpc("wc65_create_event", {
      p_chat: data.chatId,
      p_title: data.title,
      p_place: data.place || null,
      p_starts: data.startsAt,
    });
    if (made.error) throw new Error(made.error.message || "Could not create the event.");
    return { id: made.data as string };
  });
