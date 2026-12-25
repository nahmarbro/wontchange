import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { addToHighlight, deleteHighlight, getHighlights, removeFromHighlight } from "@/lib/highlights.functions";
import { ProfileAvatar } from "@/components/ProfileBits";
import { StoryDialog } from "@/components/StoriesBar";

export const highlightsQuery = (username: string) =>
  ({ queryKey: ["highlights", username], queryFn: () => getHighlights({ data: { username } }), staleTime: 60_000 }) as const;

/** Shown inside your own story: keep it on your profile as a highlight. */
export function AddToHighlight({ storyId, username }: { storyId: string; username: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const lists = useQuery({ ...highlightsQuery(username), enabled: open });
  const add = useMutation({
    mutationFn: (v: { highlightId?: string; title?: string }) => addToHighlight({ data: { postId: storyId, ...v } }),
    onSuccess: () => { toast.success("Added to your highlights."); setOpen(false); setTitle(""); void qc.invalidateQueries({ queryKey: ["highlights", username] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add to the highlight."),
  });
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-3 rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider">ADD TO HIGHLIGHT</button>;
  return (
    <div className="mt-3 grid gap-2 text-xs">
      {(lists.data ?? []).map((h) => (
        <button key={h.id} type="button" disabled={add.isPending} onClick={() => add.mutate({ highlightId: h.id })} className="rounded border border-border px-2 py-1 text-left">{h.title}</button>
      ))}
      <div className="flex gap-2">
        <input aria-label="New highlight name" placeholder="New highlight name" maxLength={24} value={title} onChange={(e) => setTitle(e.target.value)} className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1" />
        <button type="button" disabled={add.isPending || !title.trim()} onClick={() => add.mutate({ title: title.trim() })} className="rounded-full border border-border px-3 py-1 font-bold disabled:opacity-40">CREATE</button>
      </div>
      <button type="button" onClick={() => setOpen(false)} className="justify-self-start underline">Cancel</button>
    </div>
  );
}

/** The row of highlight circles on a profile. Tap one to watch it. */
export function HighlightsRow({ username, ownerId, currentUserId }: { username: string; ownerId: string; currentUserId?: string }) {
  const qc = useQueryClient();
  const lists = useQuery(highlightsQuery(username));
  const [openList, setOpenList] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const refresh = () => qc.invalidateQueries({ queryKey: ["highlights", username] });
  const remove = useMutation({
    mutationFn: (v: { highlightId: string; postId: string }) => removeFromHighlight({ data: v }),
    onSuccess: () => { setOpenList(null); void refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove it."),
  });
  const del = useMutation({
    mutationFn: (highlightId: string) => deleteHighlight({ data: { highlightId } }),
    onSuccess: () => { setOpenList(null); void refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete the highlight."),
  });
  const items = lists.data ?? [];
  if (!items.length) return null;
  const current = items.find((h) => h.id === openList);
  const mine = currentUserId === ownerId;
  return (
    <section aria-label="Highlights" className="mt-6">
      <div className="flex gap-4 overflow-x-auto pb-2">
        {items.map((h) => (
          <button key={h.id} type="button" onClick={() => { setOpenList(h.id); setIndex(0); }} className="flex w-16 shrink-0 flex-col items-center gap-1">
            <span className="rounded-full p-0.5 ring-2 ring-border">
              <ProfileAvatar src={h.stories.find((story) => story.media_type === "image" && !story.blur)?.media_url ?? null} name={h.title} className="size-14" />
            </span>
            <span className="w-full truncate text-[10px]">{h.title}</span>
          </button>
        ))}
      </div>
      {current && (
        <StoryDialog
          stories={current.stories}
          index={Math.min(index, current.stories.length - 1)}
          onIndex={setIndex}
          onClose={() => setOpenList(null)}
          currentUserId={currentUserId}
          extra={mine ? (story) => (
            <div className="mt-3 flex gap-4 text-[11px]">
              <button type="button" disabled={remove.isPending} onClick={() => remove.mutate({ highlightId: current.id, postId: story.id })} className="underline">Remove this story</button>
              <button type="button" disabled={del.isPending} onClick={() => del.mutate(current.id)} className="underline">Delete highlight</button>
            </div>
          ) : undefined}
        />
      )}
    </section>
  );
}
