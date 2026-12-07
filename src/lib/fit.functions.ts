import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fitWindows } from "./fit";

type Ranked = { post_id: string; author_id: string; average: number | string; total: number | string };

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}

async function ranking(db: SupabaseClient, window: { from: Date; to: Date }, limit: number): Promise<Ranked[]> {
  const r = await db.rpc("wc65_fit_ranking", { p_from: window.from.toISOString(), p_to: window.to.toISOString(), p_limit: limit });
  if (r.error) {
    console.error("[WONTCHANGE] fit ranking failed", r.error.message);
    throw new Error("Couldn't load the Fit of the week.");
  }
  return (r.data ?? []) as Ranked[];
}

/** Public, like the feed: only published posts from active members are ever returned. */
export const getFitOfWeek = createServerFn({ method: "GET" }).handler(async () => {
  const db = await admin();
  const { POST_SELECT, toFeedPosts } = await import("./posts.server");
  const ranked = await ranking(db, fitWindows().board, 10);
  if (!ranked.length) return [];
  const rows = await db
    .from("posts")
    .select(POST_SELECT)
    .in("id", ranked.map((r) => r.post_id))
    .eq("status", "published")
    .eq("kind", "post")
    .eq("profiles.suspended", false);
  if (rows.error) {
    console.error("[WONTCHANGE] fit posts failed", rows.error.message);
    throw new Error("Couldn't load the Fit of the week.");
  }
  const posts = new Map((await toFeedPosts(rows.data ?? [])).map((p) => [p.id, p]));
  return ranked.flatMap((r) => {
    const post = posts.get(r.post_id);
    return post ? [{ average: Number(r.average), total: Number(r.total), post }] : [];
  }).map((entry, i) => ({ rank: i + 1, ...entry }));
});

/** Last week's winner: shown as a crown next to their name. Failing to load it must never break a page. */
export const getFitWinner = createServerFn({ method: "GET" }).handler(async () => {
  const db = await admin();
  const [top] = await ranking(db, fitWindows().lastWeek, 1);
  if (!top) return null;
  const author = await db.from("profiles").select("id,username,suspended").eq("id", top.author_id).maybeSingle();
  if (author.error || !author.data || author.data.suspended) return null;
  return { userId: top.author_id, username: author.data.username as string, postId: top.post_id, average: Number(top.average) };
});
