import { useUnblocked } from "@/lib/blocks";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DAILY_PROMPTS, dailyChallenge, timeLeft, WEEKLY_PROMPTS, weeklyChallenge, type Challenge } from "@/lib/challenges";
import { feedQuery } from "@/lib/posts";
import { useUser } from "@/lib/session";
import { PostCard } from "@/components/PostCard";

const Composer = lazy(() => import("@/components/Composer").then((m) => ({ default: m.Composer })));

export const Route = createFileRoute("/challenges")({
  head: () => ({
    meta: [
      { title: "Challenges — WONTCHANGE" },
      { name: "description", content: "Today's and this week's WONTCHANGE challenges." },
      { property: "og:title", content: "Challenges — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Challenges,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

// Text on these is always black.
const DAILY = ["#ff6a2b", "#ffd400", "#45d8ff", "#ff7ebd", "#8dff6e"];
const WEEKLY = ["#b9a0ff", "#52e3ac", "#ff9470", "#93bcff"];
const colorOf = (c: Challenge) => c.kind === "daily"
  ? DAILY[DAILY_PROMPTS.findIndex((p) => p.tag === c.tag) % DAILY.length]!
  : WEEKLY[WEEKLY_PROMPTS.findIndex((p) => p.tag === c.tag) % WEEKLY.length]!;
const DAY = 86_400_000;
/** As big as fits without splitting its longest word. The display font is very wide. */
const titleSize = (title: string) => `min(${Math.min(13, 78 / Math.max(...title.split(" ").map((w) => w.length))).toFixed(1)}vw, 5rem)`;

/** The time right now, ticking. Empty until the page wakes up, so the server's clock never argues with the phone's. */
function useClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return now;
}

function Countdown({ challenge }: { challenge: Challenge }) {
  const now = useClock();
  const s = now === null ? null : Math.max(0, Math.floor((challenge.endsAt.getTime() - now) / 1000));
  const parts: [number | null, string][] = challenge.kind === "daily"
    ? [[s && Math.floor(s / 3600), "hours"], [s && Math.floor(s / 60) % 60, "min"], [s && s % 60, "sec"]]
    : [[s && Math.floor(s / 86400), "days"], [s && Math.floor(s / 3600) % 24, "hours"], [s && Math.floor(s / 60) % 60, "min"]];
  return (
    <div role="timer" aria-label={now === null ? "Time left" : timeLeft(challenge.endsAt, new Date(now))} className="flex gap-1.5">
      {parts.map(([n, word]) => (
        <span key={word} aria-hidden className="grid w-16 justify-items-center rounded-xl bg-black py-2 text-white">
          <span className="font-display text-xl font-extrabold leading-none tabular-nums">{n === null ? "--" : String(n).padStart(2, "0")}</span>
          <span className="mt-1 text-xs">{word}</span>
        </span>
      ))}
    </div>
  );
}

/** Monday to Sunday, filled in up to today. */
function WeekDots({ endsAt }: { endsAt: Date }) {
  const now = useClock();
  const today = now === null ? -1 : 6 - Math.floor((endsAt.getTime() - 1 - now) / DAY);
  return (
    <div aria-hidden className="mt-5 flex gap-1.5">
      {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className={`grid h-9 flex-1 place-items-center rounded-lg border-2 border-black text-xs font-bold ${i <= today ? "bg-black text-white" : ""} ${i === today ? "wc-dare-today" : ""}`}>{d}</span>)}
    </div>
  );
}

export function ChallengeCard({ challenge, userId = null }: { challenge: Challenge; userId?: string | null }) {
  const posts = useQuery(feedQuery({ tag: challenge.tag }));
  const { keep } = useUnblocked();
  const entries = keep(posts.data ?? [], (p) => p.author.id);
  const [joining, setJoining] = useState(false);
  return (
    <section aria-label={`${challenge.kind} challenge`} className="mt-8">
      <div className="overflow-hidden rounded-3xl text-black" style={{ background: colorOf(challenge) }}>
        <div className="p-6 pb-7 sm:p-9">
          <p className="text-sm font-bold">{challenge.kind === "daily" ? "Today's challenge" : "All week long"}</p>
          <h2 style={{ fontSize: titleSize(challenge.title) }} className="mt-3 break-words font-display font-extrabold leading-[0.92] tracking-tight">{challenge.title}</h2>
          <p className="mt-4 max-w-md text-lg font-medium leading-snug">{challenge.prompt}</p>
          {challenge.kind === "weekly" && <WeekDots endsAt={challenge.endsAt} />}
        </div>
        <div className="wc-ticket-stub flex flex-wrap items-center justify-between gap-4 border-t-[3px] border-dashed border-black/60 p-6 sm:px-9">
          <Countdown challenge={challenge} />
          {userId
            ? <button type="button" aria-expanded={joining} onClick={() => setJoining((v) => !v)} className="min-h-14 flex-1 whitespace-nowrap rounded-full bg-black px-4 font-display text-lg font-extrabold text-white transition-transform active:scale-95 sm:flex-none sm:px-8">{joining ? "Close" : "I'm in"}</button>
            : <Link to="/auth" className="grid min-h-14 flex-1 place-items-center whitespace-nowrap rounded-full bg-black px-4 font-display text-lg font-extrabold text-white transition-transform active:scale-95 sm:flex-none sm:px-8">Sign in</Link>}
        </div>
      </div>
      {joining && userId && <div className="wc-tg-rise mt-4"><Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}><Composer userId={userId} startWith={`#${challenge.tag} `} onDone={() => setJoining(false)} /></Suspense></div>}

      <div className="mt-5 flex items-baseline justify-between gap-3">
        <Link to="/tag/$tag" params={{ tag: challenge.tag }} className="truncate font-display text-xl font-extrabold">#{challenge.tag}</Link>
        {entries.length > 0 && <p className="shrink-0 text-sm text-muted-foreground">{entries.length} {entries.length === 1 ? "entry" : "entries"}</p>}
      </div>
      {posts.isPending && <div role="status" aria-label="Loading entries" className="wc-tg-wait mt-3 h-40 rounded-2xl bg-card" />}
      {posts.error && <p role="alert" className="mt-3 text-sm text-muted-foreground">Couldn't load entries.</p>}
      {posts.data && entries.length === 0 && <p className="mt-3 rounded-2xl border-2 border-dashed border-border p-8 text-center text-sm text-muted-foreground">No entries yet. The first spot is yours.</p>}
      {entries.length > 0 && (
        <>
          <div className="mt-3 columns-1 gap-4 sm:columns-2">
            {entries.slice(0, 4).map((p, i) => <PostCard key={p.id} post={p} eager={i < 2} masonry />)}
          </div>
          {entries.length > 4 && <Link to="/tag/$tag" params={{ tag: challenge.tag }} className="grid min-h-12 place-items-center rounded-full border border-border text-sm font-bold transition-colors hover:border-foreground">See all {entries.length} entries</Link>}
        </>
      )}
    </section>
  );
}

/** Turns over to show what's next, so people can plan a fit. */
export function Tomorrow({ challenge }: { challenge: Challenge }) {
  const [shown, setShown] = useState(false);
  if (!shown) return (
    <button type="button" onClick={() => setShown(true)} className="mt-8 grid min-h-44 w-full place-items-center content-center gap-2 rounded-3xl border-2 border-dashed border-foreground/40 p-6 transition-transform active:scale-[0.98]">
      <span aria-hidden className="wc-dare-shake font-display text-6xl font-extrabold leading-none">?</span>
      <span className="text-sm font-bold">Peek at tomorrow</span>
    </button>
  );
  return (
    <section aria-label="Tomorrow's challenge" className="wc-tg-flip mt-8 grid min-h-44 content-center rounded-3xl p-6 text-black" style={{ background: colorOf(challenge) }}>
      <p className="text-sm font-bold">Tomorrow</p>
      <h2 className="mt-1 font-display text-3xl font-extrabold leading-none">{challenge.title}</h2>
      <p className="mt-2 text-base">{challenge.prompt}</p>
    </section>
  );
}

function Challenges() {
  const { user } = useUser();
  const now = new Date(), daily = dailyChallenge(now), weekly = weeklyChallenge(now);
  const words = `#${daily.tag}   ★   #${weekly.tag}   ★   `.repeat(8);
  return (
    <main className="overflow-x-clip pb-14">
      <div className="relative h-60 sm:h-72">
        <div aria-hidden className="wc-tape absolute -inset-x-4 top-36 rotate-[5deg] sm:rotate-[2.5deg] overflow-hidden whitespace-pre bg-white py-2.5 text-sm font-bold text-black sm:top-48"><span className="wc-tape-run inline-block">{words}{words}</span></div>
        <h1 className="wc-tape absolute -inset-x-4 top-14 -rotate-[4deg] sm:-rotate-[1.5deg] bg-[#ffe600] py-3 text-center font-display text-[clamp(1.25rem,7.2vw,5.5rem)] font-extrabold leading-none tracking-tight text-black">CHALLENGES.</h1>
      </div>
      <div className="mx-auto max-w-3xl px-4">
        <p className="text-base">A new one every day and every week. Post your fit and it shows up here.</p>
        <ChallengeCard key={daily.tag} challenge={daily} userId={user?.id} />
        <Tomorrow challenge={dailyChallenge(new Date(now.getTime() + DAY))} />
        <div className="mt-14"><ChallengeCard key={weekly.tag} challenge={weekly} userId={user?.id} /></div>
      </div>
    </main>
  );
}
