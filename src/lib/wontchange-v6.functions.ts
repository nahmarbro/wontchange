import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
// Public read uses publishable credentials and RLS, never admin or a browser session.
export const getProfilePins = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({ userId: z.string().uuid(), offset: z.number().int().min(0).max(100000).default(0) })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const url = process.env["SUPABASE_URL"],
      key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Public profile connection is not configured.");
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
            h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const pins = await db
      .from("profile_pins")
      .select("post_id")
      .eq("user_id", data.userId)
      .order("created_at", { ascending: false })
      .range(data.offset, data.offset + 49);
    if (pins.error) throw new Error("Pinned posts could not load.");
    const ids = (pins.data ?? []).map((p) => p.post_id);
    if (!ids.length) return { posts: [], more: false };
    const rows = await db
      .from("posts")
      .select("id,caption,media_path,media_type")
      .in("id", ids)
      .eq("status", "published")
      .eq("kind", "post");
    if (rows.error) throw new Error("Pinned posts could not load.");
    const posts = await Promise.all(
      (rows.data ?? []).map(async (p) => {
        let url: string | null = null;
        if (p.media_path) {
          const r = await db.storage.from("media").createSignedUrl(p.media_path, 3600);
          url = r.error ? null : (r.data?.signedUrl ?? null);
        }
        return {
          id: String(p.id),
          caption: String(p.caption ?? ""),
          mediaType: p.media_type === "video" ? ("video" as const) : ("image" as const),
          url,
        };
      }),
    );
    const ordered = ids
      .map((id) => posts.find((p) => p.id === String(id)))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    return { posts: ordered, more: ids.length === 50 };
  });
