import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, MessageCircle, MoreHorizontal, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { postCounts } from "@/lib/post-lookups";
import { SaveToBoard } from "@/components/SaveToBoard";
import { CommentsSection, OutfitRating } from "@/components/wontchange-v6-social";

type Drawer = "comments" | "rate" | "save" | "more";

/** One quiet row under each feed post. Tap an icon and its part slides open, so a post isn't buried in buttons. */
export function FeedActions({ postId, userId, author, live, like, more }: {
  postId: string; userId: string | null; author: { id: string; username: string };
  /** Published, so people can comment on it, rate it and save it. */
  live: boolean; like: ReactNode; more: ReactNode;
}) {
  const qc = useQueryClient(), key = ["post-counts", postId, userId ?? "anon"];
  const counts = useQuery({ queryKey: key, queryFn: async () => (await postCounts(postId)) ?? null, enabled: live, staleTime: 60_000, retry: false }).data;
  const [open, setOpen] = useState<Drawer | null>(null);
  const show = (next: Drawer) => {
    // They may have just commented or rated.
    if (open === "comments" || open === "rate") void qc.invalidateQueries({ queryKey: key });
    setOpen(open === next ? null : next);
  };
  const tab = (id: Drawer, label: string, icon: ReactNode, text?: string) => (
    <button type="button" aria-label={label} aria-expanded={open === id} onClick={() => show(id)} className={`flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-bold transition-[background-color,transform] active:scale-90 ${open === id ? "bg-foreground text-background" : "hover:bg-foreground/10"}`}>{icon}{text}</button>
  );
  return (
    <div className="mt-2">
      <div className="-mx-2 flex items-center">
        {like}
        {live && tab("comments", counts ? `Comments (${counts.comments})` : "Comments", <MessageCircle aria-hidden className="size-[18px]" />, counts?.comments ? String(counts.comments) : undefined)}
        {live && userId && tab("rate", counts?.ratings ? `Rate this fit. ${counts.average.toFixed(1)} out of 10 so far` : "Rate this fit", <Star aria-hidden className="size-[18px]" />, counts?.ratings ? counts.average.toFixed(1) : undefined)}
        {live && userId && tab("save", "Save to a board", <Bookmark aria-hidden className="size-[18px]" />)}
        {userId && <span className="ml-auto">{tab("more", "More", <MoreHorizontal aria-hidden className="size-[18px]" />)}</span>}
      </div>
      {open && (
        <div key={open} className="wc-feed-drawer mt-2 rounded-xl bg-foreground/5 p-3">
          {open === "comments" && <CommentsSection client={supabase} postId={postId} currentUserId={userId} people={[{ id: author.id, label: author.username }]} onClose={() => show("comments")} />}
          {open === "rate" && userId && <OutfitRating client={supabase} currentUserId={userId} postId={postId} />}
          {open === "save" && <SaveToBoard postId={postId} onlyPanel />}
          {open === "more" && <div className="wc-feed-more flex flex-wrap items-center gap-2 text-xs">{more}</div>}
        </div>
      )}
    </div>
  );
}
