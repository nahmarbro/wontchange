import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** How the things of the people who run the app look. Everybody's app reads it. Each of them can only change their own. */
export type OwnerLook = { id: string; username: string; /** The owner. Everyone else in the list is a co-owner. */ top: boolean; /** The name in their entrance, in place of their username. */ called: string | null; auto_pin: boolean; entrance: boolean; glow: boolean; name: boolean; tag: string | null; profile: boolean; colors: [string, string, string]; dots: string[]; post: string | null };
export type OwnerStats = { members: number; joined_today: number; joined_week: number; posts: number; posts_today: number; stories_today: number; comments_today: number; lives_now: number; lives_today: number; in_lives: number };

export async function ownerRpc(fn: "wc82_looks" | "wc81_set" | "wc81_stats", args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}
export const OWNER_KEY = ["owner-look"] as const;
export const ownerLookQuery = () => queryOptions({ queryKey: OWNER_KEY, queryFn: async () => ((await ownerRpc("wc82_looks")) as OwnerLook[] | null) ?? [], staleTime: 5 * 60_000, retry: false });
const NONE: OwnerLook[] = [];
/** The owner first, then the co-owners. */
export const useLooks = () => useQuery(ownerLookQuery()).data ?? NONE;
/** This person's look, if they're one of the people who run the app. */
export const useLookOf = (userId: string | null | undefined) => useLooks().find((look) => look.id === userId) ?? null;
/** Their three colors, for the styles that move through them. */
export const ownerColors = (look: Pick<OwnerLook, "colors">) => ({ "--o1": look.colors[0], "--o2": look.colors[1], "--o3": look.colors[2] }) as React.CSSProperties;
