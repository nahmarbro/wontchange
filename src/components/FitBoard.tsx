import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CrownIcon } from "@/components/FitCrown";
import { PostCard } from "@/components/PostCard";
import { PostFill, PostPeek } from "@/components/PostPeek";
import { showScore, weekLabel, type FitWin } from "@/lib/fit";
import type { FeedPost } from "@/lib/posts.server";

export type BoardEntry = { rank: number; average: number; total: number; post: FeedPost };
// Gold, cream and sand. Second on the left, first in the middle, third on the right.
const STEP = [
  { place: "order-2", block: "min-h-40", color: "#ffc21a" },
  { place: "order-1", block: "min-h-32", color: "#f6f1e6" },
  { place: "order-3", block: "min-h-28", color: "#dccfb4" },
];

/** The gold panel at the top, with last week's winner on it. */
export function FitHero({ winner }: { winner?: FitWin }) {
  return (
    <header className="relative isolate overflow-hidden rounded-3xl bg-[#ffc21a] p-5 text-black sm:p-10">
      <span aria-hidden className="wc-fit-rays absolute left-1/2 top-1/2 -z-10 aspect-square w-[220%] sm:w-[150%]" />
      <h1 aria-label="Fit of the week" className="font-display text-[clamp(3.25rem,17vw,9rem)] font-extrabold leading-[0.82] tracking-tight"><span aria-hidden>FIT<span className="block text-[0.39em] leading-none">OF THE WEEK.</span></span></h1>
      {winner ? (
        <div className="mt-8 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <CrownIcon color="#ffffff" className="wc-fit-crown size-14 sm:size-20" />
            <Link to="/u/$username" params={{ username: winner.username }} className="mt-1 block truncate font-display text-2xl font-extrabold leading-tight sm:text-5xl">@{winner.username}</Link>
            <p className="mt-1 text-sm">Last winner. {weekLabel(winner.weekStart)}</p>
          </div>
          {showScore(winner.average) && <p className="shrink-0 rounded-2xl bg-black px-4 py-2 text-center text-[#ffc21a]"><span className="block font-display text-4xl font-extrabold leading-none tabular-nums sm:text-6xl">{winner.average.toFixed(1)}</span><span className="text-xs">out of 10</span></p>}
        </div>
      ) : <p className="mt-6 text-base font-medium">The crown is up for grabs.</p>}
    </header>
  );
}

/** The top three on their steps, then everyone else. */
export function FitBoard({ board }: { board: BoardEntry[] }) {
  const [peek, setPeek] = useState<FeedPost | null>(null);
  const top = board.slice(0, 3), rest = board.slice(3);
  return (
    <>
      <ol className="mt-5 flex items-end justify-center gap-2 sm:gap-4">
        {top.map((entry, i) => {
          const step = STEP[i]!;
          return (
            <li key={entry.post.id} aria-label={`Number ${entry.rank}`} className={`wc-fit-step min-w-0 max-w-64 flex-1 ${step.place}`} style={{ animationDelay: `${(top.length - 1 - i) * 140}ms` }}>
              <button type="button" aria-label={`See @${entry.post.author.username}'s fit`} onClick={() => setPeek(entry.post)} className="wc-profile-tile relative block aspect-[3/4] w-full overflow-hidden rounded-t-2xl bg-card transition-transform active:scale-[0.97]">
                <PostFill post={entry.post} />
              </button>
              <div className={`grid content-start justify-items-center rounded-b-2xl px-2 pb-3 pt-2 text-center text-black ${step.block}`} style={{ background: step.color }}>
                <span aria-hidden className={`font-display font-extrabold leading-none ${i === 0 ? "text-6xl" : "text-5xl"}`}>{entry.rank}</span>
                <span className="mt-1 font-display text-lg font-extrabold tabular-nums">{entry.average.toFixed(1)}</span>
                <Link to="/u/$username" params={{ username: entry.post.author.username }} className="max-w-full truncate text-xs font-bold">@{entry.post.author.username}</Link>
                <span className="text-xs">{entry.total} ratings</span>
              </div>
            </li>
          );
        })}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="mt-8 grid items-start gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {rest.map((entry) => (
            <li key={entry.post.id} aria-label={`Number ${entry.rank}`}>
              <p className="mb-2 flex items-baseline gap-3"><span className="font-display text-4xl font-extrabold leading-none">{entry.rank}</span><span className="font-bold">{entry.average.toFixed(1)}</span><span className="text-xs text-muted-foreground">{entry.total} ratings</span></p>
              <PostCard post={entry.post} masonry />
            </li>
          ))}
        </ol>
      )}
      <PostPeek post={peek} onClose={() => setPeek(null)} />
    </>
  );
}

/** Every past winner. The latest one gets the gold card. */
export function HallOfFame({ wins }: { wins: FitWin[] }) {
  return (
    <ul className="wc-feed-row -mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scroll-padding-inline:1rem]">
      {wins.map((w, i) => (
        <li key={w.weekStart} className="w-40 shrink-0 snap-start rounded-2xl p-4 text-black" style={{ background: i === 0 ? "#ffc21a" : "#f6f1e6" }}>
          <CrownIcon color={i === 0 ? "#ffffff" : "#ffc21a"} className="size-10" />
          <Link to="/u/$username" params={{ username: w.username }} className="mt-6 block truncate font-display text-lg font-extrabold">@{w.username}</Link>
          {showScore(w.average) && <p className="font-display text-4xl font-extrabold leading-none tabular-nums">{w.average.toFixed(1)}</p>}
          <p className="mt-3 text-xs">{weekLabel(w.weekStart)}</p>
          <p className="text-xs">Win number {w.number}</p>
        </li>
      ))}
    </ul>
  );
}
