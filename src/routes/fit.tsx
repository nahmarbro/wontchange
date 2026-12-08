import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { crownColor, fitOfWeekQuery, fitWinsQuery, MIN_FIT_RATINGS, weekLabel } from "@/lib/fit";
import { CrownIcon } from "@/components/FitCrown";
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
  const winner = wins.data?.[0];
  const { user } = useUser();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-extrabold tracking-tight">Fit of the week</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        The best-rated fits from the last 7 days. A fit needs at least {MIN_FIT_RATINGS} ratings from other people, and your own rating never counts.
      </p>
      {winner && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border border-border p-3 text-sm">
          <CrownIcon color={crownColor(winner.number)} className="size-5 shrink-0" />
          <span>
            Latest winner ({weekLabel(winner.weekStart)}): <Link to="/u/$username" params={{ username: winner.username }} className="font-bold underline">@{winner.username}</Link> with an average of {winner.average.toFixed(1)}.
          </span>
        </p>
      )}
      {user ? <FitBattle userId={user.id} /> : <p className="mt-6 text-sm text-muted-foreground">Sign in to vote in today's fit battle.</p>}
      {board.isPending && <p className="mt-6 text-sm text-muted-foreground">Loading…</p>}
      {board.error && <p role="alert" className="mt-6 text-sm">Couldn't load the Fit of the week. Try again in a moment.</p>}
      {board.data && board.data.board.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">Nothing has {MIN_FIT_RATINGS} ratings yet this week. Rate some fits below and check back.</p>
      )}
      <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {board.data?.board.map((entry) => (
          <li key={entry.post.id} aria-label={`Number ${entry.rank}`}>
            <p className="mb-2 text-sm font-bold">
              #{entry.rank} · {entry.average.toFixed(1)} / 10 <span className="font-normal text-muted-foreground">from {entry.total} ratings</span>
            </p>
            <PostCard post={entry.post} />
          </li>
        ))}
      </ol>
      {board.data && board.data.recent.length > 0 && (
        <section aria-label="Still collecting ratings" className="mt-10">
          <h2 className="text-lg font-extrabold tracking-tight">New this week</h2>
          <p className="mt-1 text-sm text-muted-foreground">These fits are still collecting ratings. Rate them to help them reach the board.</p>
          <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {board.data.recent.map((post) => (
              <li key={post.id}>
                <PostCard post={post} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {wins.data && wins.data.length > 0 && (
        <section aria-label="Hall of fame" className="mt-10">
          <h2 className="text-lg font-extrabold tracking-tight">Hall of fame</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {wins.data.map((w) => (
              <li key={w.weekStart} className="flex items-center gap-2">
                <CrownIcon color={crownColor(w.number)} className="size-5 shrink-0" />
                <span className="text-muted-foreground">{weekLabel(w.weekStart)}</span>
                <Link to="/u/$username" params={{ username: w.username }} className="font-bold underline">@{w.username}</Link>
                <span className="text-muted-foreground">{w.average.toFixed(1)} · win #{w.number}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
