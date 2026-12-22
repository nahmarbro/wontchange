import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { Person, ProfileMinds, Take, ThenNowPrompt } from "./minds";
import type { SupabaseClient } from "@supabase/supabase-js";

// The database functions (minds.sql) only accept the service role, so every piece of text has to come through here.
async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/** Fails closed: blocked text, text a person should look at, and a check that can't run are all refused. */
async function checkText(text: string) {
  const { moderate } = await import("./moderation.server");
  const verdict = await moderate(text);
  if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
}

async function call<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  const r = await (await admin()).rpc(fn, args);
  // P0001 is a message written for people in minds.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}

export const getProfileMinds = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(({ data }) => call<ProfileMinds | null>("wc67_profile", { p_owner: data.userId }, "Couldn't load this."));

export const savePin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ body: z.string().trim().min(1).max(160).nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    if (data.body) await checkText(data.body);
    await call("wc67_set_pin", { p_user: context.userId, p_body: data.body }, "Couldn't save that. Try again.");
    return { ok: true as const };
  });

export const getTakes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const takes = await call<Take[]>("wc67_list", { p_viewer: context.userId }, "Couldn't load takes.");
    const avatars = (await admin()).storage.from("avatars");
    // The avatars bucket is public, so pictures only need a plain link.
    const withAvatar = (p: Person): Person =>
      !p.avatar_url || /^https?:\/\//.test(p.avatar_url) ? p : { ...p, avatar_url: avatars.getPublicUrl(p.avatar_url).data.publicUrl };
    return takes.map((t) => ({ ...t, author: withAvatar(t.author), arguments: t.arguments.map((a) => ({ ...a, author: withAvatar(a.author) })) }));
  });

export const postTake = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ body: z.string().trim().min(1).max(160) }).parse(input))
  .handler(async ({ data, context }) => {
    await checkText(data.body);
    return { id: await call<string>("wc67_open_take", { p_user: context.userId, p_body: data.body }, "Couldn't post that. Try again.") };
  });

export const argueTake = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ takeId: z.string().uuid(), body: z.string().trim().min(1).max(280) }).parse(input))
  .handler(async ({ data, context }) => {
    await checkText(data.body);
    return { id: await call<string>("wc67_argue", { p_user: context.userId, p_take: data.takeId, p_body: data.body }, "Couldn't post that. Try again.") };
  });

/** With an argument, that person changed your mind. Without one, you stood by your take. */
export const settleTake = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ takeId: z.string().uuid(), argumentId: z.string().uuid().nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc67_settle", { p_user: context.userId, p_take: data.takeId, p_argument: data.argumentId }, "Couldn't settle that. Try again.");
    return { ok: true as const };
  });

export const removeMind = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ kind: z.enum(["take", "argument"]), id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc67_remove", { p_user: context.userId, p_kind: data.kind, p_id: data.id }, "Couldn't remove that. Try again.");
    return { ok: true as const };
  });

export const getThenNow = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => call<ThenNowPrompt | null>("wc67_then_now_next", { p_user: context.userId }, "Couldn't load this."));

/** No text means "still true". */
export const answerThenNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ postId: z.string().uuid(), now: z.string().trim().min(1).max(160).nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    if (data.now) await checkText(data.now);
    await call("wc67_then_now_answer", { p_user: context.userId, p_post: data.postId, p_now: data.now }, "Couldn't save that. Try again.");
    return { ok: true as const };
  });
