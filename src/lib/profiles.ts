import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Profile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  verified: boolean;
  suspended: boolean;
  theme_bg: string;
  theme_fg: string;
  theme_accent: string;
  theme_card: string;
  background_path: string | null;
  music_path: string | null;
  music_title: string;
  music_status: string;
  created_at: string;
};

// avatar_url holds either a full URL (e.g. from Google) or a path in the public "avatars" bucket.
async function withAvatar(p: Profile): Promise<Profile> {
  if (!p.avatar_url || /^https?:\/\//.test(p.avatar_url)) return p;
  // The avatars bucket is public, so a plain link works without asking storage to sign one for every picture.
  return { ...p, avatar_url: supabase.storage.from("avatars").getPublicUrl(p.avatar_url).data.publicUrl };
}

export const profileQuery = (username: string) =>
  queryOptions({
    queryKey: ["profile", username],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("username", username).maybeSingle();
      if (error) throw error;
      return data ? withAvatar(data) : null;
    },
  });

export const profileByIdQuery = (id: string) =>
  queryOptions({
    queryKey: ["profile-id", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data ? withAvatar(data) : null;
    },
  });

export const membersQuery = () =>
  queryOptions({
    queryKey: ["members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .order("verified", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) throw error;
      return Promise.all(data.map(withAvatar));
    },
  });

export const explorePeopleQuery = (term: string) =>
  queryOptions({
    queryKey: ["explore-people", term],
    enabled: term.length > 0,
    queryFn: async ({ signal }) => {
      const pattern = "%" + term.replace(/[\\%_*]/g, "\\$&") + "%";
      const search = (field: "username" | "display_name") =>
        supabase.from("profiles")
          .select("id, username, display_name, avatar_url")
          .eq("suspended", false)
          .ilike(field, pattern)
          .order("username")
          .limit(20)
          .abortSignal(signal);
      const [usernames, names] = await Promise.all([search("username"), search("display_name")]);
      if (usernames.error) throw usernames.error;
      if (names.error) throw names.error;
      const results = [...usernames.data, ...names.data];
      const unique = [...new Map(results.map((member) => [member.id, member])).values()];
      unique.sort((a, b) => Number(b.username.toLowerCase() === term) - Number(a.username.toLowerCase() === term));
      return unique.slice(0, 20).map((member) => ({
        ...member,
        avatar_url: !member.avatar_url || /^https?:\/\//.test(member.avatar_url)
          ? member.avatar_url
          : supabase.storage.from("avatars").getPublicUrl(member.avatar_url).data.publicUrl,
      }));
    },
  });

export const isAdminQuery = (userId: string) =>
  queryOptions({
    queryKey: ["is-admin", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
      if (error) throw error;
      return data === true;
    },
  });

export const isStaffQuery = (userId: string) =>
  queryOptions({
    queryKey: ["is-staff", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_staff", { _user_id: userId });
      if (error) throw error;
      return data === true;
    },
  });
