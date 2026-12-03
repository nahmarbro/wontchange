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

// avatar_url holds either a full URL (e.g. from Google) or a path in the private "avatars" bucket.
async function withAvatar(p: Profile): Promise<Profile> {
  if (!p.avatar_url || /^https?:\/\//.test(p.avatar_url)) return p;
  const { data } = await supabase.storage.from("avatars").createSignedUrl(p.avatar_url, 60 * 60 * 24 * 7);
  return { ...p, avatar_url: data?.signedUrl ?? null };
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
