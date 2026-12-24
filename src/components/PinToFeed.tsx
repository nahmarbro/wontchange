import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { OWNER_KEY, ownerRpc, useLookOf, type OwnerLook } from "@/lib/owner";

/** Shows a change right away, and puts it back if it didn't save. */
export function useOwnerChange(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: Partial<OwnerLook>) => ownerRpc("wc81_set", { p: change }),
    onMutate: async (change) => { await qc.cancelQueries({ queryKey: OWNER_KEY }); const before = qc.getQueryData<OwnerLook[]>(OWNER_KEY); if (before) qc.setQueryData(OWNER_KEY, before.map((look) => (look.id === userId ? { ...look, ...change } : look))); return before; },
    onError: (e, _change, before) => { if (before) qc.setQueryData(OWNER_KEY, before); toast.error(e instanceof Error ? e.message : "Couldn't save that. Try again."); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: OWNER_KEY }); void qc.invalidateQueries({ queryKey: ["feed", "pinned"] }); },
  });
}

/** In the More menu on their own posts, for the people who run the app. */
export function PinToFeed({ postId, userId }: { postId: string; userId: string }) {
  const look = useLookOf(userId), change = useOwnerChange(userId);
  if (!look) return null;
  const on = look.post === postId;
  return <button type="button" aria-pressed={on} disabled={change.isPending} onClick={() => change.mutate({ post: on ? null : postId }, { onSuccess: () => toast.success(on ? "Taken off the top of the feed." : "Pinned to the top of everyone's feed.") })} className="min-h-9 rounded-full border border-border px-4 font-bold">{on ? "Unpin from the feed" : "Pin to top of feed"}</button>;
}
