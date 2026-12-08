import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

/** A member's highlights: public, still-live stories they chose to keep. Close-friends stories are never included. */
export const getHighlights = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ username: z.string().max(24) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const owner = await db.from("profiles").select("id").eq("username", data.username.toLowerCase()).eq("suspended", false).maybeSingle();
    if (owner.error || !owner.data) return [];
    const lists = await db.from("wc66_highlights").select("id, title").eq("user_id", owner.data.id).order("created_at", { ascending: true }).limit(10);
    if (lists.error || !lists.data?.length) return [];
    const ids = lists.data.map((row) => row.id as string);
    const items = await db.from("wc66_highlight_items").select("highlight_id, post_id, added_at").in("highlight_id", ids).order("added_at", { ascending: true }).limit(300);
    if (items.error || !items.data?.length) return [];
    const posts = await db.from("posts").select(POST_SELECT).in("id", items.data.map((row) => row.post_id as string))
      .eq("status", "published").eq("kind", "story").eq("audience", "public").eq("profiles.suspended", false);
    if (posts.error) return [];
    const feed = new Map((await toFeedPosts(posts.data ?? [])).map((post) => [post.id, post]));
    return lists.data.flatMap((row) => {
      const stories = items.data.filter((item) => item.highlight_id === row.id).flatMap((item) => { const post = feed.get(item.post_id as string); return post ? [post] : []; });
      return stories.length ? [{ id: row.id as string, title: row.title as string, stories }] : [];
    });
  });

const addInput = z.object({ postId: z.string().uuid(), highlightId: z.string().uuid().optional(), title: z.string().trim().max(24).optional() });

/** Add one of your own public stories to a highlight (new or existing). A new name is safety-checked first, failing closed. */
export const addToHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => addInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!data.highlightId && !data.title) throw new Error("Give the highlight a name.");
    if (!data.highlightId && data.title) {
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate(data.title);
      if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    }
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.rpc("wc66_highlight_add", { p_post: data.postId, p_highlight: data.highlightId ?? null, p_title: data.highlightId ? null : data.title ?? null });
    if (r.error) throw new Error(r.error.message || "Could not add to the highlight.");
    return { ok: true as const };
  });

export const removeFromHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ highlightId: z.string().uuid(), postId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.rpc("wc66_highlight_remove", { p_highlight: data.highlightId, p_post: data.postId });
    if (r.error) throw new Error(r.error.message || "Could not remove it.");
    return { ok: true as const };
  });

export const deleteHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ highlightId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.rpc("wc66_highlight_delete", { p_highlight: data.highlightId });
    if (r.error) throw new Error(r.error.message || "Could not delete the highlight.");
    return { ok: true as const };
  });
