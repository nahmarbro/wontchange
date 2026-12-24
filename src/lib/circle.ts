import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type CirclePerson = { id: string; username: string; name: string; avatar_url: string | null };
export type CircleHome = {
  code: string; circle: (CirclePerson & { since: string; streak: number })[]; asks: CirclePerson[]; sent: CirclePerson[];
  brought: CirclePerson[]; by: CirclePerson | null; /** You hid who brought you in. */ hidden: boolean;
};
export type CircleWith = { state: "none" | "can_ask" | "sent" | "asked" | "in"; since: string | null; streak: number; by: CirclePerson | null; brought: number };

export async function circleRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (supabase as any).rpc(name, args);
  if (error) throw new Error(error.message || "Something went wrong. Try again.");
  return data as T;
}
export const circleQuery = (userId: string) => queryOptions({ queryKey: ["circle", userId], queryFn: () => circleRpc<CircleHome>("wc90_home"), staleTime: 60_000, retry: false, enabled: !!userId });
export const circleWithQuery = (userId: string, other: string) => queryOptions({ queryKey: ["circle-with", userId, other], queryFn: () => circleRpc<CircleWith | null>("wc90_with", { p_user: other }), staleTime: 60_000, retry: false, enabled: !!userId && !!other && userId !== other });

/** Bring in this many people with your link and you get the Connector badge. */
export const CONNECTOR_AT = 3;
export const CODE = /^[a-z0-9]{6,20}$/;
export const inviteLink = (origin: string, code: string) => `${origin}/join/${code}`;

/** The people in your Circle. The feed and lives use this, so anything odd just means nobody goes first. */
export const circleSet = (home: CircleHome | undefined, by: "id" | "username") => new Set((home?.circle ?? []).map((p) => p[by]));

/** Your Circle first, and everything else in the order it was already in. */
export function circleFirst<T>(items: T[], ids: Set<string> | undefined, idOf: (item: T) => string) {
  if (!ids?.size) return items;
  return [...items.filter((x) => ids.has(idOf(x))), ...items.filter((x) => !ids.has(idOf(x)))];
}

// The code waits here between the invite page and the sign up form.
const KEY = "wc-invite";
export const keepInvite = (code: string) => { try { sessionStorage.setItem(KEY, code); } catch { /* They can still join, just without the invite. */ } };
export const keptInvite = () => { try { const code = sessionStorage.getItem(KEY); return code && CODE.test(code) ? code : null; } catch { return null; } };
export const dropInvite = () => { try { sessionStorage.removeItem(KEY); } catch { /* Nothing was kept. */ } };

/** "since March 2027" */
export const sinceText = (at: string) => `since ${new Date(at).toLocaleDateString("en-US", { month: "long", year: "numeric" })}`;
export const streakText = (days: number) => `${days} ${days === 1 ? "day" : "days"} in a row`;
