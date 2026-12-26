import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type BlurWhy = "revealing" | "drugs";
/** What this person asked to see without the blur. "adult" is false until they've said they're 18. */
export type Shown = { adult: boolean; revealing: boolean; drugs: boolean };
export const HIDDEN: Shown = { adult: false, revealing: false, drugs: false };

export async function blurRpc<T>(name: "wc102_mine" | "wc102_show" | "wc102_mark", args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (supabase as any).rpc(name, args);
  if (error) throw new Error(error.message || "Something went wrong. Try again.");
  return data as T;
}
export const shownQuery = (userId: string) => queryOptions({
  queryKey: ["blur-shown", userId], enabled: !!userId, staleTime: 5 * 60_000, retry: 1,
  queryFn: async () => (await blurRpc<Shown | null>("wc102_mine")) ?? HIDDEN,
});

/**
 * "open" shows it, "tap" blurs it until it's tapped, and "shut" is for people who haven't said they're 18.
 * "site" is the iPhone app: Apple only allows revealing photos once somebody turned them on from the website.
 */
export function coverFor(why: BlurWhy, shown: Shown, app = false): "open" | "tap" | "shut" | "site" {
  if (!shown.adult) return "shut";
  if (shown[why]) return "open";
  return app && why === "revealing" ? "site" : "tap";
}
