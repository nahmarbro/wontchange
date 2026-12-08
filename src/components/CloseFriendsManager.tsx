import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getCloseFriends, setCloseFriend } from "@/lib/close-friends.functions";
import { explorePeopleQuery } from "@/lib/profiles";

/** Pick the people who can see your close-friends-only stories. Only you can see this list. */
export function CloseFriendsManager({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [term, setTerm] = useState("");
  const clean = term.trim().replace(/^@/, "").toLowerCase();
  const friends = useQuery({ queryKey: ["close-friends", userId], queryFn: () => getCloseFriends(), staleTime: 30_000 });
  const people = useQuery(explorePeopleQuery(clean.length >= 2 ? clean : ""));
  const change = useMutation({
    mutationFn: (v: { friendId: string; on: boolean }) => setCloseFriend({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["close-friends", userId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update your close friends."),
  });
  const mine = new Set((friends.data ?? []).map((f) => f.id));
  return (
    <section className="grid gap-3 text-sm" aria-label="Close friends">
      <h2 className="font-display text-lg font-bold tracking-wider">CLOSE FRIENDS</h2>
      <p className="text-xs text-muted-foreground">Share a story with only these people. They aren't told they were added, and only you can see this list.</p>
      <input aria-label="Find people to add" placeholder="Search @people to add" value={term} maxLength={30} onChange={(e) => setTerm(e.target.value)} className="rounded border border-border bg-background px-2 py-1.5" />
      {clean.length >= 2 && people.data && (
        <ul className="grid gap-1">
          {people.data.filter((p) => p.id !== userId).slice(0, 8).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span>@{p.username}</span>
              <button type="button" disabled={change.isPending} onClick={() => change.mutate({ friendId: p.id, on: !mine.has(p.id) })} className="rounded-full border border-border px-3 py-1 text-xs font-bold">
                {mine.has(p.id) ? "REMOVE" : "ADD"}
              </button>
            </li>
          ))}
          {!people.data.length && <li className="text-xs text-muted-foreground">No people found.</li>}
        </ul>
      )}
      <h3 className="text-xs font-bold tracking-wider">YOUR LIST ({friends.data?.length ?? 0})</h3>
      <ul className="grid gap-1">
        {(friends.data ?? []).map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-2">
            <span>@{f.username}</span>
            <button type="button" disabled={change.isPending} onClick={() => change.mutate({ friendId: f.id, on: false })} className="text-xs underline">Remove</button>
          </li>
        ))}
        {friends.isSuccess && !friends.data.length && <li className="text-xs text-muted-foreground">Nobody yet.</li>}
      </ul>
    </section>
  );
}
