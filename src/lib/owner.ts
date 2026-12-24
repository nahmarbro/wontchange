import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** How the owner's things look. Everybody's app reads it. Only the owner can change it. */
export type OwnerLook = { id: string; username: string; auto_pin: boolean; entrance: boolean; glow: boolean; name: boolean; tag: string | null; profile: boolean; colors: [string, string, string]; dots: string[]; post: string | null };
export type OwnerStats = { members: number; joined_today: number; joined_week: number; posts: number; posts_today: number; stories_today: number; comments_today: number; lives_now: number; lives_today: number; in_lives: number };

export async function ownerRpc(fn: "wc81_look" | "wc81_set" | "wc81_stats", args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}
export const OWNER_KEY = ["owner-look"] as const;
export const ownerLookQuery = () => queryOptions({ queryKey: OWNER_KEY, queryFn: async () => ((await ownerRpc("wc81_look")) as OwnerLook | null) ?? null, staleTime: 5 * 60_000, retry: false });
export const useOwnerLook = () => useQuery(ownerLookQuery()).data ?? null;
/** The owner's three colors, for the styles that move through them. */
export const ownerColors = (look: Pick<OwnerLook, "colors">) => ({ "--o1": look.colors[0], "--o2": look.colors[1], "--o3": look.colors[2] }) as React.CSSProperties;
