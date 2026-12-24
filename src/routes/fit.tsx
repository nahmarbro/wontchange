import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fitOfWeekQuery, fitWinsQuery, MIN_FIT_RATINGS } from "@/lib/fit";
import { FitBoard, FitHero, HallOfFame } from "@/components/FitBoard";
import { PostCard } from "@/components/PostCard";
import { FitBattle } from "@/components/FitBattle";
import { useUser } from "@/lib/session";

export const Route = createFileRoute("/fit")({
  head: () => ({
    meta: [
      { title: "Fit of the week — WONTCHANGE" },
      { name: "description", content: "The top-rated fits of the week on WONTCHANGE." },
      { property: "og:title", content: "Fit of the week — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FitOfWeek,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function FitOfWeek() {
  const board = useQuery(fitOfWeekQuery());
  const wins = useQuery(fitWinsQuery());
  const { user } = useUser();
  const heading = "font-display text-3xl font-extrabold leading-none tracking-tight sm:text-5xl";
  return (
    <main className="mx-auto max-w-5xl px-4 py-5 sm:py-8">
      <FitHero winner={wins.data?.[0]} />
      {user ? <FitBattle userId={user.id} /> : <Link to="/auth" className="mt-6 flex min-h-14 items-center justify-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground transition-transform active:scale-95">Sign in to vote in today's battle</Link>}

      <section aria-label="Leaderboard" className="mt-14">
        <h2 className={heading}>Top fits right now</h2>
        <p className="mt-2 text-sm text-muted-foreground">From the last 7 days. A fit needs {MIN_FIT_RATINGS} ratings from other people to get on.</p>
        {board.isPending && <div role="status" aria-label="Loading" className="wc-tg-wait mt-5 h-72 rounded-3xl bg-card" />}
        {board.error && <p role="alert" className="mt-5 text-sm">Couldn't load the Fit of the week. Try again in a moment.</p>}
        {board.data && board.data.board.length === 0 && (
          <div className="mt-5 grid grid-cols-3 items-end gap-2 text-center text-black sm:mx-auto sm:max-w-xl">
            {[["2", "h-20", "#f6f1e6"], ["1", "h-32", "#ffc21a"], ["3", "h-14", "#dccfb4"]].map(([n, h, color]) => <span key={n} aria-hidden className={`wc-fit-step grid place-items-center rounded-t-2xl font-display text-4xl font-extrabold ${h}`} style={{ background: color }}>{n}</span>)}
            <p className="col-span-3 pt-2 text-sm text-foreground">Nobody's up here yet. Rate some fits below and fill it.</p>
          </div>
        )}
        {board.data && board.data.board.length > 0 && <FitBoard board={board.data.board} />}
      </section>

      {board.data && board.data.recent.length > 0 && (
        <section aria-label="Still collecting ratings" className="mt-14">
          <h2 className={heading}>Rate these</h2>
          <p className="mt-2 text-sm text-muted-foreground">{user ? "Tap the star under a fit to rate it. A few more ratings could put it on the podium." : "These fits still need ratings to get on the podium."}</p>
          <div className="mt-5 columns-1 gap-4 sm:columns-2 lg:columns-3">
            {board.data.recent.map((post) => <PostCard key={post.id} post={post} masonry />)}
          </div>
        </section>
      )}
      {wins.data && wins.data.length > 0 && (
        <section aria-label="Hall of fame" className="mt-14">
          <h2 className={heading}>Hall of fame</h2>
          <HallOfFame wins={wins.data} />
        </section>
      )}
    </main>
  );
}
