import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Board names are user text, so they are safety-checked first (fail closed); the database then enforces the limits as the signed-in user. */
export const createBoard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ name: z.string().trim().min(1).max(40) }).parse(input))
  .handler(async ({ data, context }) => {
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.name);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    const db = context.supabase as unknown as SupabaseClient;
    const made = await db.rpc("wc65_create_board", { p_name: data.name });
    if (made.error) throw new Error(made.error.message || "Could not create the board.");
    return { id: made.data as string };
  });

/**
 * The posts saved on one of the caller's boards. The list of saved ids is read as the user (so only the owner can see it);
 * the posts themselves come back through the same published-only, active-author rules as every feed.
 */
export const getBoardPosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ boardId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const saved = await db.from("wc65_board_posts").select("post_id,created_at").eq("board_id", data.boardId).order("created_at", { ascending: false }).limit(200);
    if (saved.error) throw new Error("Couldn't load this board.");
    const ids = ((saved.data ?? []) as { post_id: string }[]).map((r) => r.post_id);
    if (!ids.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const rows = await supabaseAdmin.from("posts").select(POST_SELECT).in("id", ids).eq("status", "published").eq("profiles.suspended", false).eq("kind", "post").is("expires_at", null);
    if (rows.error) throw new Error("Couldn't load this board.");
    const feed = await toFeedPosts(rows.data ?? []);
    return ids.flatMap((id) => feed.filter((p) => p.id === id));
  });
