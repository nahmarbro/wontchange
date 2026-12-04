// EDIT THIS FILE ONLY. Point it at your app's existing Supabase client and tables.
export { supabase } from "@/integrations/supabase/client"; // <- change path if yours differs

export const TABLES = {
  profiles: "profiles",   // your profiles table
  comments: "comments",   // your comments table
};

export const COLS = {
  profileId: "id",            // profiles primary key (= auth user id)
  username: "username",
  displayName: "display_name",
  avatar: "avatar_url",
  commentId: "id",
  commentPost: "post_id",
  commentUser: "user_id",
  commentBody: "content",     // could be "body" or "text" in your app
  commentCreated: "created_at",
};
