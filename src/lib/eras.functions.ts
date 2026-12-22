import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { parseMusicLink, type MusicLink } from "./music-links";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Era = {
  id: string; name: string; is_public: boolean; created_at: string;
  avatar_url: string | null; background_url: string | null; music_url: string | null; music_title: string; music_link: MusicLink | null;
  bg: string; fg: string; card: string; accent: string; style_accent: string | null;
  mood: string | null; layout: "grid" | "list";
};
type Row = {
  id: string; name: string; is_public: boolean; created_at: string; avatar_url: string | null; background_path: string | null;
  theme_bg: string; theme_fg: string; theme_accent: string; theme_card: string; music_path: string | null; music_title: string; link_url: string | null;
  mood: string | null; accent: string | null; layout: string; staff_scheme: { background: string; foreground: string; card: string; accent: string } | null;
};

async function call<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  // P0001 is a message written for people in eras-and-quotes.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}

async function load(owner: string, viewer: string | null): Promise<Era[]> {
  const rows = await call<Row[]>("wc68_list_eras", { p_owner: owner, p_viewer: viewer }, "Couldn't load eras.");
  const { signPath } = await import("./posts.server");
  return Promise.all(rows.map(async (r) => ({
    id: r.id, name: r.name, is_public: r.is_public, created_at: r.created_at,
    avatar_url: await signPath("avatars", r.avatar_url),
    background_url: await signPath("avatars", r.background_path),
    music_url: await signPath("media", r.music_path),
    music_title: r.music_title,
    music_link: r.link_url ? parseMusicLink(r.link_url) : null,
    bg: r.staff_scheme?.background ?? r.theme_bg, fg: r.staff_scheme?.foreground ?? r.theme_fg,
    card: r.staff_scheme?.card ?? r.theme_card, accent: r.staff_scheme?.accent ?? r.theme_accent,
    style_accent: r.accent, mood: r.mood, layout: r.layout === "list" ? "list" as const : "grid" as const,
  })));
}

/** The eras a member lets everyone see. */
export const getEras = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(({ data }) => load(data.userId, null));

/** Your own, private ones included. */
export const getMyEras = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => load(context.userId, context.userId));

export const saveEra = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ name: z.string().trim().min(1).max(30), isPublic: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.name);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    return { id: await call<string>("wc68_save_era", { p_user: context.userId, p_name: data.name, p_public: data.isPublic }, "Couldn't save this era. Try again.") };
  });

export const wearEra = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc68_wear_era", { p_user: context.userId, p_era: data.id }, "Couldn't switch looks. Try again.");
    return { ok: true as const };
  });

export const setEraPublic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid(), isPublic: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc68_set_era", { p_user: context.userId, p_era: data.id, p_public: data.isPublic }, "Couldn't change that. Try again.");
    return { ok: true as const };
  });

export const deleteEra = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await call("wc68_delete_era", { p_user: context.userId, p_era: data.id }, "Couldn't delete that. Try again.");
    return { ok: true as const };
  });
