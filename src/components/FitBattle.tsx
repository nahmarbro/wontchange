import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getFitBattle, voteFitBattle } from "@/lib/fit-battle.functions";
import { PostCard } from "@/components/PostCard";

type Counts = { a: number; b: number };
const winner = (c: Counts) => (c.a === c.b ? "tie" : c.a > c.b ? "a" : "b");

function Result({ counts, side }: { counts: Counts | null; side: "a" | "b" }) {
  if (!counts) return null;
  const total = counts.a + counts.b;
  const pct = total ? Math.round((counts[side] / total) * 100) : 0;
  return <p className="mt-2 text-sm font-bold">{counts[side]} {counts[side] === 1 ? "vote" : "votes"} · {pct}%</p>;
}

/** Today's head-to-head between two fits. Pick the one you like better; the counts show after you vote. */
export function FitBattle({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const battle = useQuery({ queryKey: ["fit-battle", userId], queryFn: () => getFitBattle(), staleTime: 30_000 });
  const vote = useMutation({
    mutationFn: (v: { day: string; choice: "a" | "b" }) => voteFitBattle({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fit-battle", userId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save your vote."),
  });
  const t = battle.data?.today;
  const y = battle.data?.yesterday;
  return (
    <section aria-label="Fit battle" className="mt-8">
      <h2 className="text-lg font-extrabold tracking-tight">Today's fit battle</h2>
      {battle.isPending && <p className="mt-2 text-sm text-muted-foreground">Loading…</p>}
      {battle.isError && <p role="alert" className="mt-2 text-sm">Couldn't load the fit battle. Try again in a moment.</p>}
      {battle.isSuccess && !t && <p className="mt-2 text-sm text-muted-foreground">No battle yet. It needs fits from two different people this week.</p>}
      {t && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.isParticipant ? "You're in this battle. You can't vote in it, but you can watch the votes come in." : t.myVote ? "Thanks for voting. The battle resets at midnight UTC." : "Which fit wins? Tap Vote on your favorite."}
          </p>
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            {(["a", "b"] as const).map((side) => (
              <div key={side}>
                <PostCard post={t[side]!} />
                {!t.isParticipant && !t.myVote && (
                  <button type="button" disabled={vote.isPending} onClick={() => vote.mutate({ day: t.day, choice: side })} className="mt-2 w-full rounded-full bg-primary px-4 py-2 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50">
                    VOTE FOR {side === "a" ? "LEFT" : "RIGHT"}
                  </button>
                )}
                {t.myVote === side && <p className="mt-2 text-xs font-bold tracking-wider">YOUR VOTE</p>}
                <Result counts={t.counts} side={side} />
              </div>
            ))}
          </div>
        </>
      )}
      {y && (
        <p className="mt-6 rounded-lg border border-border p-3 text-sm">
          Yesterday: {winner(y.counts) === "tie" ? "a tie" : <>@{(winner(y.counts) === "a" ? y.a : y.b)!.author.username} won</>} ({y.counts.a}–{y.counts.b}).
        </p>
      )}
    </section>
  );
}
