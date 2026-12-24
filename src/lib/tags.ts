import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalize } from "@/lib/moderation";
import { useLooks, type OwnerLook } from "@/lib/owner";

/** A tag the owner gave a verified member, and what it lets them do. */
export type MemberTag = { id: string; username: string; tag: string; colors: [string, string, string]; /** Moving colors on their name. */ name: boolean; /** Entrance on their profile. */ profile: boolean; /** Entrance when they go up in a live. */ entrance: boolean; /** Moving glow when they talk. */ glow: boolean; own_colors: boolean; own_words: boolean };
export type TagPerson = { id: string; username: string; display_name: string; avatar_url: string | null };
/** What the owner's and a member's look have in common: everything needed to draw one. */
export type Look = Pick<OwnerLook, "id" | "username" | "tag" | "colors" | "name" | "profile" | "entrance" | "glow"> & { called?: string | null };

export async function tagRpc(fn: "wc93_list" | "wc93_people" | "wc93_give" | "wc93_take" | "wc93_my_colors", args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}
export const TAGS_KEY = ["member-tags"] as const;
const list = <T,>(data: unknown) => (Array.isArray(data) ? (data as T[]) : []);
export const tagsQuery = () => queryOptions({ queryKey: TAGS_KEY, queryFn: async () => list<MemberTag>(await tagRpc("wc93_list")), staleTime: 5 * 60_000, retry: false });
/** Comes back null for anybody but the owner. */
export const tagPeopleQuery = () => queryOptions({ queryKey: ["tag-people"], queryFn: async () => { const data = await tagRpc("wc93_people"); return data ? list<TagPerson>(data).map((p) => ({ ...p, avatar_url: !p.avatar_url || /^https?:\/\//.test(p.avatar_url) ? p.avatar_url : supabase.storage.from("avatars").getPublicUrl(p.avatar_url).data.publicUrl })) : null; }, retry: false });

const NONE: MemberTag[] = [];
export const useTags = () => useQuery(tagsQuery()).data ?? NONE;
/** How somebody looks, whether they run the app or the owner gave them a tag. To check who runs the app, use useLookOf(). */
export function useAnyLook(): (id: string | null | undefined) => Look | null {
  const looks = useLooks(), tags = useTags();
  return (id) => looks.find((l) => l.id === id) ?? tags.find((t) => t.id === id) ?? null;
}

/** So nobody who picks their own words can pass as staff. The owner can still give out any of these. */
export function soundsLikeStaff(tag: string) {
  const plain = normalize(tag).replace(/[^a-z]/g, "");
  return /owner|admin|moderator|staff|founder|official|support|wontchange/.test(plain) || /^(the|head|chief)?mods?$/.test(plain);
}
