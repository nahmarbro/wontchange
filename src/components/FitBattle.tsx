import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PostFill, PostPeek } from "@/components/PostPeek";
import { getFitBattle, voteFitBattle } from "@/lib/fit-battle.functions";
import type { FeedPost } from "@/lib/posts.server";

type Counts = { a: number; b: number };
const winner = (c: Counts) => (c.a === c.b ? "tie" : c.a > c.b ? "a" : "b");
const share = (c: Counts, side: "a" | "b") => (c.a + c.b ? Math.round((c[side] / (c.a + c.b)) * 100) : 0);
// The two corners: black against cream, with gold in between.
const CORNER = { a: "bg-[#161616] text-white", b: "bg-[#f6f1e6] text-black" } as const;
const BUTTON = { a: "bg-[#ffc21a] text-black", b: "bg-black text-white" } as const;

/** Today's head-to-head between two fits. Pick the one you like better; the counts show after you vote. */
export function FitBattle({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [peek, setPeek] = useState<FeedPost | null>(null);
  const battle = useQuery({ queryKey: ["fit-battle", userId], queryFn: () => getFitBattle(), staleTime: 30_000 });
  const vote = useMutation({
    mutationFn: (v: { day: string; choice: "a" | "b" }) => voteFitBattle({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fit-battle", userId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save your vote."),
  });
  const t = battle.data?.today;
  const y = battle.data?.yesterday;
  return (
    <section aria-label="Fit battle" className="mt-12">
      <h2 className="font-display text-3xl font-extrabold leading-none tracking-tight sm:text-5xl">Today's battle</h2>
      {battle.isPending && <div role="status" aria-label="Loading" className="wc-tg-wait mt-4 h-72 rounded-3xl bg-card" />}
      {battle.isError && <p role="alert" className="mt-3 text-sm">Couldn't load the fit battle. Try again in a moment.</p>}
      {battle.isSuccess && !t && <p className="mt-3 text-sm text-muted-foreground">No battle yet. It needs fits from two different people this week.</p>}
      {t && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.isParticipant ? "You're in this one, so you can't vote. Watch the votes come in." : t.myVote ? "Thanks for voting. The battle resets at midnight UTC." : "Which outfit is put together better? Vote on the clothes, not the person. Tap a photo to see all of it."}
          </p>
          <div className="relative mt-4 grid grid-cols-2 overflow-hidden rounded-3xl ring-1 ring-foreground/15">
            {(["a", "b"] as const).map((side) => {
              const post = t[side]!, lost = !!t.counts && winner(t.counts) !== "tie" && winner(t.counts) !== side;
              return (
                <div key={side} className={`grid min-w-0 grid-cols-1 content-start gap-3 p-2.5 sm:p-4 ${side === "a" ? "wc-fight-left" : "wc-fight-right"} ${CORNER[side]}`}>
                  <button type="button" aria-label={`See @${post.author.username}'s whole fit`} onClick={() => setPeek(post)} className={`aspect-[3/4] overflow-hidden rounded-2xl bg-current/10 transition-[transform,filter] active:scale-[0.97] ${lost ? "grayscale" : ""}`}><PostFill post={post} eager /></button>
                  <p className={`truncate px-1 font-display text-base font-extrabold sm:text-2xl ${side === "b" ? "text-right" : ""}`}>@{post.author.username}</p>
                  {!t.isParticipant && !t.myVote && (
                    <button type="button" aria-label={`VOTE FOR ${side === "a" ? "LEFT" : "RIGHT"}`} disabled={vote.isPending} onClick={() => vote.mutate({ day: t.day, choice: side })} className={`min-h-12 rounded-full text-sm font-bold tracking-wider transition-transform active:scale-95 disabled:opacity-50 ${BUTTON[side]}`}>VOTE</button>
                  )}
                  {t.counts && (
                    <div className={`grid gap-1.5 px-1 ${side === "b" ? "justify-items-end" : "justify-items-start"}`}>
                      <p className="text-sm font-bold">{t.counts[side]} {t.counts[side] === 1 ? "vote" : "votes"} · {share(t.counts, side)}%</p>
                      {t.myVote === side && <p className="wc-mind-stamp w-fit -rotate-3 rounded-md border-[3px] border-current px-2 py-0.5 font-display text-sm font-extrabold">YOUR VOTE</p>}
                    </div>
                  )}
                </div>
              );
            })}
            {/* Halfway down the photos: they're three quarters as wide as they're tall. */}
            <span aria-hidden className="wc-fight-vs pointer-events-none absolute left-1/2 top-[27vw] grid size-16 place-items-center rounded-full bg-[#ffc21a] font-display text-2xl text-black font-extrabold sm:top-56 sm:size-24 sm:text-4xl">VS</span>
            {t.counts && t.counts.a + t.counts.b > 0 && (
              <div aria-hidden className="col-span-2 flex h-5 border-t-4 border-[#ffc21a] bg-[#f6f1e6]"><span className="wc-tg-grow origin-left border-r-4 border-[#ffc21a] bg-[#161616]" style={{ width: `${share(t.counts, "a")}%` }} /></div>
            )}
          </div>
        </>
      )}
      {y && (
        <p className="mt-3 text-sm text-muted-foreground">
          Yesterday: {winner(y.counts) === "tie" ? "a tie" : <>@{(winner(y.counts) === "a" ? y.a : y.b)!.author.username} won</>} ({y.counts.a}–{y.counts.b}).
        </p>
      )}
      <PostPeek post={peek} onClose={() => setPeek(null)} />
    </section>
  );
}
