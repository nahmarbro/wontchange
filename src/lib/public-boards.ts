import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getPostsByIds } from "@/lib/boards.functions";
import type { FeedPost } from "@/lib/posts.server";

export type PublicBoard = { id: string; name: string; public: boolean; owner: string; username: string; avatar_url: string | null; count: number; covers: string[] };
export type OpenBoard = Omit<PublicBoard, "count" | "covers"> & { posts: string[] };
export type Pinned = { post: string; username: string; more: number };

export async function boardRpc<T>(fn: "wc83_boards" | "wc83_board" | "wc83_board_public" | "wc83_pins", args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as T;
}
/** Asks for the posts in small groups, so a long board isn't one huge request. */
async function posts(ids: string[]) {
  const unique = [...new Set(ids)], parts: string[][] = [];
  for (let i = 0; i < unique.length; i += 60) parts.push(unique.slice(i, i + 60));
  return new Map((await Promise.all(parts.map((part) => getPostsByIds({ data: { ids: part } })))).flat().map((post) => [post.id, post] as const));
}
const pick = (from: Map<string, FeedPost>, ids: string[]) => ids.flatMap((id) => from.get(id) ?? []);

/** Everybody's boards, or one person's, each with up to four posts for its cover. */
export const boardListQuery = (owner: string | null, viewer: string | null) => queryOptions({
  queryKey: ["public-boards", owner ?? "all", viewer ?? "anon"], staleTime: 60_000, retry: false,
  queryFn: async () => {
    const boards = await boardRpc<PublicBoard[]>("wc83_boards", { p_owner: owner });
    const found = await posts(boards.flatMap((b) => b.covers));
    return boards.map((b) => ({ ...b, cover: pick(found, b.covers) }));
  },
});
export const openBoardQuery = (id: string, viewer: string | null) => queryOptions({
  queryKey: ["public-board", id, viewer ?? "anon"], staleTime: 60_000, retry: false,
  queryFn: async () => { const board = await boardRpc<OpenBoard | null>("wc83_board", { p_board: id }); return board && { ...board, list: pick(await posts(board.posts), board.posts) }; },
});
export const everyonesPinsQuery = (viewer: string | null) => queryOptions({
  queryKey: ["everyones-pins", viewer ?? "anon"], staleTime: 60_000, retry: false,
  queryFn: async () => { const pins = await boardRpc<Pinned[]>("wc83_pins"); const found = await posts(pins.map((p) => p.post)); return pins.flatMap((p) => { const post = found.get(p.post); return post ? [{ ...p, post }] : []; }); },
});
