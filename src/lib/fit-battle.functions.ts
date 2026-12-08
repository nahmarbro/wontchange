import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pickPair, utcDay, yesterdayOf } from "./fit-battle";

type Battle = { day: string; post_a: string; post_b: string };

async function loadBattle(db: SupabaseClient, day: string): Promise<Battle | null> {
  const r = await db.from("wc66_fit_battles").select("day, post_a, post_b").eq("day", day).maybeSingle();
  return r.error ? null : (r.data as Battle | null);
}

/** Today's battle is created on first look: two recent photo fits by different people. */
async function ensureToday(db: SupabaseClient, day: string): Promise<Battle | null> {
  const existing = await loadBattle(db, day);
  if (existing) return existing;
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const found = await db.from("posts").select("id, user_id, profiles!inner(suspended)")
    .eq("status", "published").eq("kind", "post").eq("audience", "public").eq("media_type", "image").is("expires_at", null)
    .eq("profiles.suspended", false).gte("created_at", since).order("created_at", { ascending: false }).limit(60);
  if (found.error) return null;
  const pair = pickPair((found.data ?? []) as { id: string; user_id: string }[]);
  if (!pair) return null;
  // The day is the primary key, so if two people open the page at once only one battle is kept.
  await db.from("wc66_fit_battles").upsert({ day, post_a: pair[0].id, post_b: pair[1].id }, { onConflict: "day", ignoreDuplicates: true });
  return loadBattle(db, day);
}

async function tally(db: SupabaseClient, day: string) {
  const r = await db.from("wc66_fit_battle_votes").select("choice").eq("day", day).limit(5000);
  const rows = (r.data ?? []) as { choice: string }[];
  return { a: rows.filter((v) => v.choice === "a").length, b: rows.filter((v) => v.choice === "b").length };
}

export const getFitBattle = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const today = utcDay();
    const battle = await ensureToday(db, today);
    const yesterday = await loadBattle(db, yesterdayOf(today));
    const ids = [battle?.post_a, battle?.post_b, yesterday?.post_a, yesterday?.post_b].filter((id): id is string => !!id);
    if (!ids.length) return { today: null, yesterday: null };
    const rows = await db.from("posts").select(POST_SELECT).in("id", ids).eq("status", "published").eq("profiles.suspended", false);
    const feed = new Map((await toFeedPosts(rows.data ?? [])).map((post) => [post.id, post]));
    const side = (b: Battle) => ({ a: feed.get(b.post_a) ?? null, b: feed.get(b.post_b) ?? null });

    let todayOut = null;
    if (battle) {
      const sides = side(battle);
      const mine = await db.from("wc66_fit_battle_votes").select("choice").eq("day", battle.day).eq("user_id", context.userId).maybeSingle();
      const myVote = (mine.data?.choice as "a" | "b" | undefined) ?? null;
      const mineOwn = [sides.a, sides.b].some((p) => p?.author.id === context.userId);
      // Counts stay hidden until you have voted (or you are one of the two), so they can't sway your vote.
      todayOut = sides.a && sides.b ? { day: battle.day, ...sides, myVote, isParticipant: mineOwn, counts: myVote || mineOwn ? await tally(db, battle.day) : null } : null;
    }
    let yesterdayOut = null;
    if (yesterday) {
      const sides = side(yesterday);
      if (sides.a && sides.b) yesterdayOut = { day: yesterday.day, ...sides, counts: await tally(db, yesterday.day) };
    }
    return { today: todayOut, yesterday: yesterdayOut };
  });

export const voteFitBattle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), choice: z.enum(["a", "b"]) }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.rpc("wc66_battle_vote", { p_day: data.day, p_choice: data.choice });
    if (r.error) throw new Error(r.error.message || "Could not save your vote.");
    return { ok: true as const };
  });
