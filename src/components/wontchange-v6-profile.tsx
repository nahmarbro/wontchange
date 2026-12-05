import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getProfilePins } from "@/lib/wontchange-v6.functions";
import { Button } from "@/components/ui/button";
import { Surface } from "./wontchange-v6-social";
export function ProfilePinBoard({
  profileUserId,
  currentUserId,
}: {
  profileUserId: string;
  currentUserId: string | null;
}) {
  const [offset, setOffset] = useState(0);
  const fetchPins = useServerFn(getProfilePins),
    qc = useQueryClient();
  const pins = useQuery({
    queryKey: ["wc6-pins", profileUserId, offset, currentUserId],
    queryFn: async () => {
      // An owner can read their private pin rows; posts and media are still public-only.
      if (currentUserId === profileUserId) {
        const db = supabase as any;
        const r = await db
          .from("profile_pins")
          .select("post_id")
          .eq("user_id", profileUserId)
          .order("created_at", { ascending: false })
          .range(offset, offset + 49);
        if (r.error) throw new Error("Pins could not load.");
        const ids = (r.data ?? []).map((x: { post_id: string }) => x.post_id);
        if (!ids.length) return { posts: [], more: false };
        const rows = await db
          .from("posts")
          .select("id,caption,media_path,media_type")
          .in("id", ids)
          .eq("status", "published");
        if (rows.error) throw rows.error;
        const posts = await Promise.all(
          (rows.data ?? []).map(
            async (p: {
              id: string;
              caption: string;
              media_type: string;
              media_path: string | null;
            }) => {
              let url: string | null = null;
              if (p.media_path) {
                const s = await db.storage.from("media").createSignedUrl(p.media_path, 3600);
                url = s.data?.signedUrl ?? null;
              }
              return {
                id: String(p.id),
                caption: p.caption,
                mediaType: p.media_type === "video" ? ("video" as const) : ("image" as const),
                url,
              };
            },
          ),
        );
        return { posts, more: ids.length === 50 };
      }
      return fetchPins({ data: { userId: profileUserId, offset } });
    },
  });
  const unpin = useMutation({
    mutationFn: async (id: string) => {
      const r = await (supabase as any)
        .from("profile_pins")
        .delete()
        .eq("user_id", currentUserId)
        .eq("post_id", id);
      if (r.error) throw new Error("Could not remove this pin.");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wc6-pins", profileUserId] }),
  });
  return (
    <Surface>
      {pins.isPending ? (
        <p>Loading pins…</p>
      ) : pins.error ? (
        <p role="alert">{pins.error.message}</p>
      ) : !pins.data.posts.length ? (
        <p>No public pinned posts.</p>
      ) : (
        <div className="wc6-pins">
          {pins.data.posts.map(
            (p: { id: string; caption: string; mediaType: string; url: string | null }) => (
              <article key={p.id} className="wc6-pin">
                {p.url ? (
                  p.mediaType === "video" ? (
                    <video src={p.url} controls playsInline preload="none" />
                  ) : (
                    <img src={p.url} alt={p.caption || "Pinned post"} />
                  )
                ) : (
                  <p>{p.caption || "Pinned post"}</p>
                )}
                {currentUserId === profileUserId && (
                  <Button
                    variant="outline"
                    className="wc6-action"
                    aria-label="Remove pin"
                    disabled={unpin.isPending}
                    onClick={() => unpin.mutate(p.id)}
                  >
                    Unpin
                  </Button>
                )}
              </article>
            ),
          )}
        </div>
      )}
      {pins.data?.more && (
        <Button variant="outline" onClick={() => setOffset((o) => o + 50)}>
          Next pins
        </Button>
      )}
      {offset > 0 && (
        <Button variant="ghost" onClick={() => setOffset((o) => Math.max(0, o - 50))}>
          Previous pins
        </Button>
      )}
      {unpin.error && <p role="alert">{unpin.error.message}</p>}
    </Surface>
  );
}
