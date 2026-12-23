import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { fromBase64, isOurWav } from "./wav";

export type CustomSound = { id: string; name: string; waiting: boolean; url: string | null };
export type MySounds = { verified: boolean; sounds: CustomSound[] };
export type WaitingSound = { id: string; name: string; username: string; mine: boolean; url: string | null };

const BUCKET = "soundboard";
async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}
async function rpc<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  const r = await (await admin()).rpc(fn, args);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}
/** Swaps where a file is kept for a link that lasts an hour. */
async function withLinks<T extends { path: string }>(rows: T[]): Promise<(Omit<T, "path"> & { url: string | null })[]> {
  const signed = rows.length ? (await (await admin()).storage.from(BUCKET).createSignedUrls(rows.map((r) => r.path), 3600)).data ?? [] : [];
  const urls = new Map(signed.flatMap((s) => (s.path && s.signedUrl && !s.error ? [[s.path, s.signedUrl] as const] : [])));
  return rows.map(({ path, ...rest }) => ({ ...rest, url: urls.get(path) ?? null }));
}
const id = z.object({ id: z.string().uuid() });

export const getMySounds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MySounds> => {
    const mine = await rpc<{ verified: boolean; sounds: { id: string; name: string; waiting: boolean; path: string }[] } | null>("wc75_sound_list", { p_user: context.userId }, "Couldn't load your sounds.");
    return { verified: !!mine?.verified, sounds: await withLinks(mine?.sounds ?? []) };
  });

export const addMySound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().trim().min(1).max(20), wav: z.string().max(330_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    // The badge first: no work for somebody who can't add one anyway.
    await rpc("wc75_can_add", { p_user: context.userId }, "Couldn't add that. Try again.");
    const bytes = fromBase64(data.wav);
    if (!isOurWav(bytes)) throw new Error("That sound didn't work. Try a different file.");
    const { moderate } = await import("./moderation.server");
    const words = await moderate(data.name);
    if (!words.allowed || words.needsReview) throw new Error(blockedMessage(words));
    const heard = await moderate(`A short soundboard clip named: ${data.name}`, [{ kind: "audio", dataUrl: `data:audio/wav;base64,${data.wav}`, filename: "sound.wav" }], { requireMediaReview: true });
    if (!heard.allowed && !heard.needsReview) throw new Error(blockedMessage(heard));
    const path = `${context.userId}/${crypto.randomUUID()}.wav`, files = (await admin()).storage.from(BUCKET);
    const sent = await files.upload(path, bytes, { contentType: "audio/wav" });
    if (sent.error) throw new Error("Couldn't add that. Try again.");
    try { await rpc("wc75_sound_add", { p_user: context.userId, p_name: data.name, p_path: path, p_ok: heard.allowed }, "Couldn't add that. Try again."); }
    catch (e) { await files.remove([path]).catch(() => undefined); throw e; }
    return { waiting: !heard.allowed };
  });

export const removeSound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(async ({ data, context }) => {
    const path = await rpc<string>("wc75_sound_remove", { p_user: context.userId, p_id: data.id }, "Couldn't delete that. Try again.");
    await (await admin()).storage.from(BUCKET).remove([path]).catch(() => undefined);
    return { ok: true as const };
  });

/** For staff. Nobody else gets anything back. */
export const getWaitingSounds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WaitingSound[]> => withLinks((await rpc<(Omit<WaitingSound, "url"> & { path: string })[] | null>("wc75_sound_waiting", { p_user: context.userId }, "Couldn't load sounds.")) ?? []));
export const approveSound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(async ({ data, context }) => { await rpc("wc75_sound_approve", { p_user: context.userId, p_id: data.id }, "Couldn't approve that. Try again."); return { ok: true as const }; });
