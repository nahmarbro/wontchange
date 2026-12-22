import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

export type DailyAnswers = {
  day: string; count: number; mine: { id: string; body: string } | null;
  /** Null until you have answered, so nobody can peek by looking at the network. */
  answers: { id: string; body: string; author: { id: string; username: string; display_name: string; avatar_url: string | null } }[] | null;
};

async function call<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  // P0001 is a message written for people in prompt-stickers-duos.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}

export const getDailyAnswers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const today = await call<DailyAnswers>("wc69_today", { p_user: context.userId }, "Couldn't load today's question.");
    const { signPath } = await import("./posts.server");
    return { ...today, answers: today.answers && await Promise.all(today.answers.map(async (a) => ({ ...a, author: { ...a.author, avatar_url: await signPath("avatars", a.author.avatar_url) } }))) };
  });

export const answerDaily = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), body: z.string().trim().min(1).max(200) }).parse(input))
  .handler(async ({ data, context }) => {
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.body);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    await call("wc69_answer", { p_user: context.userId, p_day: data.day, p_body: data.body }, "Couldn't post that. Try again.");
    return { ok: true as const };
  });

export const deleteDailyAnswer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc69_delete_answer", { p_user: context.userId, p_id: data.id }, "Couldn't remove that. Try again.");
    return { ok: true as const };
  });
