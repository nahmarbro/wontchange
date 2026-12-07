import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fitWindows, recentWeekStarts, weekWindow, type FitWin } from "./fit";

type Ranked = { post_id: string; author_id: string; average: number | string; total: number | string };

/**
 * Shares one answer between everyone who asks within `ttlMs`, and makes simultaneous callers wait for the same lookup.
 * Each uncached call opens database connections, and the free plan only has a few dozen, so this keeps busy moments
 * (many people opening the app at once) from using them all. Failures are not remembered.
 */
let epoch = 0;
/** Forgets every shared answer (used by tests). */
export const resetFitCaches = () => { epoch++; };

export function memoFor<T>(ttlMs: number, load: () => Promise<T>): () => Promise<T> {
  let hit: { at: number; epoch: number; value: Promise<T> } | null = null;
  return () => {
    if (hit && hit.epoch === epoch && Date.now() - hit.at < ttlMs) return hit.value;
    const value = load();
    const entry = { at: Date.now(), epoch, value };
    hit = entry;
    value.catch(() => {
      if (hit === entry) hit = null;
    });
    return value;
  };
}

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
const loadBoard = async () => {
  const db = await admin();
  const { POST_SELECT, toFeedPosts } = await import("./posts.server");
  const window = fitWindows().board;
  const ranked = await ranking(db, window, 10);
  const [rows, newest] = await Promise.all([
    ranked.length
      ? db.from("posts").select(POST_SELECT).in("id", ranked.map((r) => r.post_id)).eq("status", "published").eq("kind", "post").eq("profiles.suspended", false)
      : Promise.resolve({ data: [], error: null }),
    db.from("posts").select(POST_SELECT).eq("status", "published").eq("kind", "post").is("expires_at", null).eq("profiles.suspended", false).gte("created_at", window.from.toISOString()).order("created_at", { ascending: false }).limit(24),
  ]);
  if (rows.error || newest.error) {
    console.error("[WONTCHANGE] fit posts failed", (rows.error ?? newest.error)?.message);
    throw new Error("Couldn't load the Fit of the week.");
  }
  const posts = new Map((await toFeedPosts(rows.data ?? [])).map((p) => [p.id, p]));
  const board = ranked.flatMap((r) => {
    const post = posts.get(r.post_id);
    return post ? [{ average: Number(r.average), total: Number(r.total), post }] : [];
  }).map((entry, i) => ({ rank: i + 1, ...entry }));
  // Fits from the last 7 days that are still collecting their first ratings, so new posts are never missing from this page.
  const onBoard = new Set(board.map((b) => b.post.id));
  const recent = (await toFeedPosts(newest.data ?? [])).filter((p) => !onBoard.has(p.id)).slice(0, 12);
  return { board, recent };
};
const boardOnce = memoFor(60_000, loadBoard);
export const getFitOfWeek = createServerFn({ method: "GET" }).handler(() => boardOnce());

const checkedWeeks = new Set<string>();

/**
 * Every Fit of the week win ever recorded. A finished week's winner is saved the first time anyone asks after the
 * week ends, and is never overwritten afterwards, so crowns are permanent even if ratings change later.
 * Failing to record or load must never break a page.
 */
const loadWins = async (): Promise<FitWin[]> => {
  const db = await admin();
  const weeks = recentWeekStarts(new Date(), 8);
  const have = await db.from("wc65_fit_wins").select("week_start").in("week_start", weeks);
  const saved = new Set(((have.data ?? []) as { week_start: string }[]).map((r) => r.week_start));
  await Promise.all(weeks.map(async (week) => {
    if (saved.has(week) || checkedWeeks.has(week)) return;
    try {
      const [top] = await ranking(db, weekWindow(week), 1);
      checkedWeeks.add(week);
      if (!top) return;
      const put = await db.from("wc65_fit_wins").upsert(
        { week_start: week, user_id: top.author_id, post_id: top.post_id, average: Number(top.average), total: Number(top.total) },
        { onConflict: "week_start", ignoreDuplicates: true },
      );
      if (put.error) console.error("[WONTCHANGE] fit win not saved", put.error.message);
    } catch (e) {
      console.error("[WONTCHANGE] fit win check failed", e instanceof Error ? e.message : e);
    }
  }));
  const all = await db.from("wc65_fit_wins").select("week_start,user_id,post_id,average,total").order("week_start", { ascending: true });
  if (all.error) {
    console.error("[WONTCHANGE] fit wins failed", all.error.message);
    throw new Error("Couldn't load the Fit of the week wins.");
  }
  const rows = (all.data ?? []) as { week_start: string; user_id: string; post_id: string | null; average: number | string; total: number }[];
  if (!rows.length) return [];
  const people = await db.from("profiles").select("id,username,suspended").in("id", [...new Set(rows.map((r) => r.user_id))]);
  if (people.error) throw new Error("Couldn't load the Fit of the week wins.");
  const names = new Map(((people.data ?? []) as { id: string; username: string; suspended: boolean }[]).filter((p) => !p.suspended).map((p) => [p.id, p.username]));
  const counts = new Map<string, number>();
  return rows
    .flatMap((r) => {
      const username = names.get(r.user_id);
      if (!username) return [];
      const number = (counts.get(r.user_id) ?? 0) + 1;
      counts.set(r.user_id, number);
      return [{ weekStart: r.week_start, userId: r.user_id, username, postId: r.post_id, average: Number(r.average), total: r.total, number }];
    })
    .reverse();
};
const winsOnce = memoFor(5 * 60_000, loadWins);
export const getFitWins = createServerFn({ method: "GET" }).handler(() => winsOnce());
