import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Duo = { id: string; name: string; started_at: string; members: { id: string; username: string }[] };
export type DuoRequest = { id: string; name: string; mine: boolean; username: string };

async function call<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  // P0001 is a message written for people in prompt-stickers-duos.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}

/** A live duo, by its own id or by one of its people. */
export const getDuo = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ id: z.string().uuid().optional(), userId: z.string().uuid().optional() }).refine((v) => !!v.id !== !!v.userId).parse(input))
  .handler(({ data }) => call<Duo | null>("wc69_duo", { p_id: data.id ?? null, p_member: data.userId ?? null }, "Couldn't load this duo."));

export const getDuoRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => call<DuoRequest[]>("wc69_duo_requests", { p_user: context.userId }, "Couldn't load duo requests."));

export const askDuo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ friendId: z.string().uuid(), name: z.string().trim().min(1).max(30) }).parse(input))
  .handler(async ({ data, context }) => {
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.name);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    await call("wc69_duo_ask", { p_user: context.userId, p_friend: data.friendId, p_name: data.name }, "Couldn't send that. Try again.");
    return { ok: true as const };
  });

export const replyDuo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid(), yes: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc69_duo_reply", { p_user: context.userId, p_id: data.id, p_yes: data.yes }, "Couldn't save that. Try again.");
    return { ok: true as const };
  });

/** Leaves a duo, or takes back a request. */
export const endDuo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc69_duo_end", { p_user: context.userId, p_id: data.id }, "Couldn't do that. Try again.");
    return { ok: true as const };
  });
