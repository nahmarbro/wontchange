import { supabase } from "@/integrations/supabase/client";
import { batcher, groupBy } from "./batch";

/** The database never sends back more rows than this in one answer. */
const MOST_ROWS = 1000;
type Client = typeof supabase;

async function likesOf(ids: string[]): Promise<Map<string, string[]>> {
  const { data, error } = await supabase.from("likes").select("post_id, user_id").in("post_id", ids);
  if (error) throw error;
  // Too many likes for one answer: ask in halves, so no count comes up short.
  if (data.length >= MOST_ROWS && ids.length > 1) {
    const half = Math.ceil(ids.length / 2), [a, b] = await Promise.all([likesOf(ids.slice(0, half)), likesOf(ids.slice(half))]);
    return new Map([...a, ...b]);
  }
  return new Map([...groupBy(data, "post_id")].map(([id, rows]) => [id, rows.map((r) => r.user_id)]));
}
/** Who liked a post. */
export const postLikes = batcher(likesOf);

/** Signed links for many files at once; one that can't be opened is left out. */
async function links(client: Client, paths: string[]) {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await client.storage.from("media").createSignedUrls(paths, 3600);
  for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  return out;
}

/** The extra photos on a multi-photo post, in order. */
export const postPhotos = batcher(async (ids) => {
  // This table isn't in the generated types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).from("wc62_post_media").select("post_id, storage_path, position").in("post_id", ids).order("position", { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as { post_id: string; storage_path: string }[], signed = await links(supabase, rows.map((r) => r.storage_path));
  return new Map([...groupBy(rows, "post_id")].map(([id, list]) => [id, list.flatMap((r) => signed.get(r.storage_path) ?? [])]));
});

/** A member's own verification logo, "basic" if they switched it off, or nothing if they never had one. */
export const badgeLogo = batcher(async (ids) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).from("wc63_verification_badges").select("user_id, storage_path, hidden").in("user_id", ids);
  if (error) throw error;
  const rows = (data ?? []) as { user_id: string; storage_path: string | null; hidden: boolean }[], signed = await links(supabase, [...new Set(rows.flatMap((r) => (r.hidden || !r.storage_path ? [] : [r.storage_path])))]);
  // A logo that exists but couldn't be opened is "failed", not "none", so the one on screen stays.
  return new Map(rows.flatMap((r) => (r.hidden ? [[r.user_id, "basic"]] : r.storage_path ? [[r.user_id, signed.get(r.storage_path) ?? "failed"]] : []) as [string, string][]));
});

export type PostCounts = { comments: number; ratings: number; average: number };
/** Every row for these posts. Too many for one answer means asking in halves, so nothing comes up short. */
async function rowsFor<R>(table: string, columns: string, ids: string[]): Promise<R[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).from(table).select(columns).in("post_id", ids);
  if (error) throw error;
  if (data.length < MOST_ROWS || ids.length < 2) return data as R[];
  const half = Math.ceil(ids.length / 2);
  return (await Promise.all([rowsFor<R>(table, columns, ids.slice(0, half)), rowsFor<R>(table, columns, ids.slice(half))])).flat();
}
/** How many comments and ratings each post has, one request each for the whole screen. */
export const postCounts = batcher(async (ids) => {
  const [comments, ratings] = await Promise.all([rowsFor<{ post_id: string }>("post_comments", "post_id", ids), rowsFor<{ post_id: string; score: number }>("wc3_ratings", "post_id, score", ids)]);
  const said = groupBy(comments, "post_id"), rated = groupBy(ratings, "post_id");
  return new Map(ids.map((id) => { const scores = rated.get(id) ?? []; return [id, { comments: said.get(id)?.length ?? 0, ratings: scores.length, average: scores.length ? scores.reduce((sum, r) => sum + Number(r.score), 0) / scores.length : 0 }]; }));
});
