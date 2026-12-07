import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

const pollInput = z.object({
  chatId: z.string().uuid(),
  question: z.string().trim().min(1).max(120),
  options: z.array(z.string().trim().min(1).max(60)).min(2).max(6),
  multi: z.boolean().default(false),
});

/**
 * Poll wording is user text shown to a whole group, so it is safety-checked first and the poll is held
 * back (fail closed) if the check blocks it, wants a person to look, or cannot run. The database
 * function then re-checks membership, the group type and all limits as the signed-in user.
 */
export const createPoll = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => pollInput.parse(input))
  .handler(async ({ data, context }) => {
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate([data.question, ...data.options].join("\n"));
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const db = context.supabase as unknown as SupabaseClient;
    const made = await db.rpc("wc65_create_poll", {
      p_chat: data.chatId,
      p_question: data.question,
      p_options: data.options,
      p_multi: data.multi,
    });
    if (made.error) throw new Error(made.error.message || "Could not create the poll.");
    return { id: made.data as string };
  });
