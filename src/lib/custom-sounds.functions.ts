import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SOUNDS } from "./live-sounds";
import { fromBase64, isOurWav } from "./wav";

export type CustomSound = { id: string; name: string; waiting: boolean; url: string | null };
export type MySounds = { verified: boolean; sounds: CustomSound[] };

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
    // No safety check, by the owner's choice: only verified members can add sounds, and what people say on their mic isn't checked either.
    const path = `${context.userId}/${crypto.randomUUID()}.wav`, files = (await admin()).storage.from(BUCKET);
    const sent = await files.upload(path, bytes, { contentType: "audio/wav" });
    if (sent.error) throw new Error("Couldn't add that. Try again.");
    try { await rpc("wc75_sound_add", { p_user: context.userId, p_name: data.name, p_path: path, p_ok: true }, "Couldn't add that. Try again."); }
    catch (e) { await files.remove([path]).catch(() => undefined); throw e; }
    return { ok: true as const };
  });

export const removeSound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(async ({ data, context }) => {
    const path = await rpc<string>("wc75_sound_remove", { p_user: context.userId, p_id: data.id }, "Couldn't delete that. Try again.");
    await (await admin()).storage.from(BUCKET).remove([path]).catch(() => undefined);
    return { ok: true as const };
  });

/** For the iPhone app's own sound: has everybody in the live play it. No sound stops yours. The database checks who may. */
export const playLiveSound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ liveId: z.string().uuid(), sound: z.string().max(40).nullable(), loud: z.number().min(0).max(1) }).parse(d))
  .handler(async ({ data, context }) => {
    let url: string | null = null;
    if (data.sound && !SOUNDS.some((s) => s.id === data.sound)) {
      // The link is made here, from their own list, so nobody can send people somewhere else.
      const mine = await rpc<{ sounds: { id: string; waiting: boolean; path: string }[] } | null>("wc75_sound_list", { p_user: context.userId }, "That sound didn't play. Try again.");
      const found = mine?.sounds.find((s) => s.id === data.sound && !s.waiting);
      url = found ? (await withLinks([found]))[0]?.url ?? null : null;
      if (!url) throw new Error("That sound isn't there anymore.");
    }
    await rpc("wc107_sound", { p_user: context.userId, p_live: data.liveId, p_sound: data.sound, p_url: url, p_loud: data.loud }, "That sound didn't play. Try again.");
    return { ok: true as const };
  });
