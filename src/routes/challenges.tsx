import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { dailyChallenge, timeLeft, weeklyChallenge, type Challenge } from "@/lib/challenges";
import { feedQuery } from "@/lib/posts";
import { PostCard } from "@/components/PostCard";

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

export function ChallengeCard({ challenge }: { challenge: Challenge }) {
  const posts = useQuery(feedQuery({ tag: challenge.tag }));
  const entries = posts.data ?? [];
  return (
    <section aria-label={`${challenge.kind} challenge`} className="mt-6 rounded-xl border border-border p-4">
      <p className="text-[11px] font-bold tracking-[0.2em] text-muted-foreground">{challenge.kind === "daily" ? "TODAY" : "THIS WEEK"} · {timeLeft(challenge.endsAt)}</p>
      <h2 className="mt-1 text-xl font-extrabold tracking-tight">{challenge.title}</h2>
      <p className="mt-1 text-sm">{challenge.prompt}</p>
      <p className="mt-2 text-sm text-muted-foreground">Join in by adding <Link to="/tag/$tag" params={{ tag: challenge.tag }} className="font-bold underline">#{challenge.tag}</Link> to your caption.</p>
      {posts.isPending && <p className="mt-4 text-sm text-muted-foreground">Loading entries…</p>}
      {posts.error && <p role="alert" className="mt-4 text-sm text-muted-foreground">Couldn't load entries.</p>}
      {posts.data && entries.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No entries yet. Be the first.</p>}
      {entries.length > 0 && (
        <>
          <p className="mt-4 text-xs text-muted-foreground">{entries.length} {entries.length === 1 ? "entry" : "entries"}</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {entries.slice(0, 4).map((p, i) => <PostCard key={p.id} post={p} eager={i < 2} />)}
          </div>
          {entries.length > 4 && <Link to="/tag/$tag" params={{ tag: challenge.tag }} className="mt-3 inline-block text-xs underline">SEE ALL #{challenge.tag.toUpperCase()}</Link>}
        </>
      )}
    </section>
  );
}

function Challenges() {
  const now = new Date();
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-extrabold tracking-tight">Challenges</h1>
      <p className="mt-1 text-sm text-muted-foreground">A new prompt every day and every week (UTC). Post with the hashtag and your fit shows up here.</p>
      <ChallengeCard challenge={dailyChallenge(now)} />
      <ChallengeCard challenge={weeklyChallenge(now)} />
    </main>
  );
}
