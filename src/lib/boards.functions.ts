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

/** Public posts by id, in the order asked for. The same published-only, active-author rules as every feed. */
export const getPostsByIds = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ ids: z.array(z.string().uuid()).max(60) }).parse(input))
  .handler(async ({ data }) => {
    if (!data.ids.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const rows = await supabaseAdmin.from("posts").select(POST_SELECT).in("id", data.ids).eq("status", "published").eq("profiles.suspended", false).eq("kind", "post").is("expires_at", null);
    if (rows.error) throw new Error("Couldn't load these posts.");
    const feed = new Map((await toFeedPosts(rows.data ?? [])).map((post) => [post.id, post]));
    return data.ids.flatMap((id) => feed.get(id) ?? []);
  });
