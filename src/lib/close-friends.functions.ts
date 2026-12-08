import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Your close friends list (only you can read it). */
export const getCloseFriends = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const list = await db.from("wc66_close_friends").select("friend_id, created_at").order("created_at", { ascending: false }).limit(200);
    if (list.error) throw new Error("Could not load your close friends.");
    const ids = (list.data ?? []).map((row) => row.friend_id as string);
    if (!ids.length) return [] as { id: string; username: string; display_name: string }[];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const people = await supabaseAdmin.from("profiles").select("id, username, display_name").in("id", ids).eq("suspended", false);
    const byId = new Map((people.data ?? []).map((p) => [p.id, p]));
    return ids.flatMap((id) => { const p = byId.get(id); return p ? [{ id: p.id, username: p.username, display_name: p.display_name }] : []; });
  });

/** Add or remove someone. The database function enforces the rules (active account, not blocked, 200 max). */
export const setCloseFriend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ friendId: z.string().uuid(), on: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.rpc("wc66_set_close_friend", { p_friend: data.friendId, p_on: data.on });
    if (r.error) throw new Error(r.error.message || "Could not update your close friends.");
    return { ok: true as const };
  });

/**
 * Friends-only stories you are allowed to see. The database decides: the story ids come from a read made AS YOU
 * (row-level security only returns your own and your friends' stories); only then are they loaded for display.
 */
export const getFriendStories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = context.supabase as unknown as SupabaseClient;
    const allowed = await me.from("posts").select("id").eq("status", "friends").eq("kind", "story").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(40);
    if (allowed.error) throw new Error("Couldn't load close friends stories.");
    const ids = (allowed.data ?? []).map((row) => row.id as string);
    if (!ids.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const rows = await supabaseAdmin.from("posts").select(POST_SELECT).in("id", ids).eq("status", "friends").eq("kind", "story").eq("profiles.suspended", false).order("created_at", { ascending: false });
    if (rows.error) throw new Error("Couldn't load close friends stories.");
    return toFeedPosts(rows.data ?? []);
  });
