import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery, useSuspenseInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { posts as brandPosts } from "@/lib/catalog";
import { friendStoriesQuery, pagedFeedQuery, storiesQuery, trendingQuery } from "@/lib/posts";
import { useUser } from "@/lib/session";
import { profileByIdQuery } from "@/lib/profiles";
import { PostCard } from "@/components/PostCard";
import { Composer } from "@/components/Composer";
import { StoriesBar } from "@/components/StoriesBar";
import { LiveRow } from "@/components/Live";
import { NextPlan } from "@/components/Plans";
import { TurnOnAlerts } from "@/components/TurnOnAlerts";
import { DailyQuestion } from "@/components/DailyQuestion";
import { InstallPrompt } from "@/components/InstallPrompt";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Feed — WONTCHANGE" },
      { name: "description", content: "A safe, kind place for friends and clothes. Share photos, videos, stories and music." },
      { property: "og:title", content: "The Feed — WONTCHANGE" },
      { property: "og:description", content: "A safe, kind place for friends and clothes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureInfiniteQueryData(pagedFeedQuery()),
      context.queryClient.ensureQueryData(storiesQuery()),
      context.queryClient.ensureQueryData(trendingQuery()),
    ]),
  component: Feed,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <main className="mx-auto max-w-3xl px-5 py-20 text-center text-sm text-muted-foreground">
      <h1 className="font-display text-2xl font-bold text-foreground">THE FEED DIDN'T LOAD.</h1>
      <p className="mt-3">{error instanceof Error ? error.message : "Something went wrong while loading the feed."}</p>
      <button type="button" onClick={() => window.location.reload()} className="mt-6 border border-border px-4 py-2 text-xs font-bold tracking-wider text-foreground">
        TRY AGAIN
      </button>
    </main>
  ),
  notFoundComponent: () => null,
});

function Feed() {
  const { user } = useUser();
  const { data: profile } = useQuery({ ...profileByIdQuery(user?.id ?? ""), enabled: !!user });
  const feed = useSuspenseInfiniteQuery(pagedFeedQuery());
  const posts = feed.data.pages.flat();
  const { data: publicStories } = useSuspenseQuery(storiesQuery());
  const friendStories = useQuery(friendStoriesQuery(user?.id ?? ""));
  const stories = [...(friendStories.data ?? []), ...publicStories];
  const { data: trending } = useSuspenseQuery(trendingQuery());
  const [composing, setComposing] = useState(false);

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-12">
      <h1 className="font-display text-6xl font-extrabold leading-none tracking-tight sm:text-7xl">THE FEED.</h1>
      <p className="mt-4 text-sm text-muted-foreground">A place for friends. A place for clothes. A place where everyone is welcome.</p>
      <InstallPrompt />

      {user ? (
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setComposing((v) => !v)} className="bg-primary px-5 py-3 text-xs font-bold tracking-wider text-primary-foreground">
            {composing ? "CLOSE" : "+ CREATE POST OR STORY"}
          </button>
          {profile?.username && (
            <Link to="/u/$username" params={{ username: profile.username }} className="border border-border px-5 py-3 text-xs font-bold tracking-wider hover:border-foreground">
              MY PUBLIC PROFILE
            </Link>
          )}
        </div>
      ) : (
        <Link to="/auth" className="mt-8 inline-block bg-primary px-5 py-3 text-xs font-bold tracking-wider text-primary-foreground">SIGN IN TO POST</Link>
      )}
      {composing && user && <div className="mt-6"><Composer userId={user.id} onDone={() => setComposing(false)} /></div>}

      {user && <TurnOnAlerts />}
      {user && <LiveRow userId={user.id} />}
      {user && <NextPlan userId={user.id} />}
      <StoriesBar stories={stories} currentUserId={user?.id} />
      {user && <DailyQuestion userId={user.id} />}

      {trending.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-sm font-bold tracking-wider">TRENDING</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {trending.map((t) => (
              <Link key={t.tag} to="/tag/$tag" params={{ tag: t.tag }} className="rounded-full border border-border px-3 py-1.5 text-xs hover:border-foreground">
                #{t.tag} <span className="text-muted-foreground">{t.count}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <h2 className="mt-12 font-display text-lg font-bold tracking-wider">RECENT FITS</h2>
      <div className="mt-6 columns-1 gap-4 sm:columns-2 lg:columns-3" data-testid="masonry-feed">
        {posts.map((p, i) => <PostCard key={p.id} post={p} eager={i < 3} feedSound masonry />)}
      </div>

      {(feed.hasNextPage || feed.isFetchNextPageError) && (
        <div className="mt-6 text-center">
          <button
            type="button"
            disabled={feed.isFetching}
            onClick={() => void feed.fetchNextPage()}
            className="border border-border px-5 py-3 text-xs font-bold tracking-wider disabled:opacity-50"
          >
            {feed.isFetchingNextPage ? "LOADING…" : feed.isFetchNextPageError ? "TRY LOADING OLDER POSTS AGAIN" : "LOAD OLDER POSTS"}
          </button>
        </div>
      )}

      <h2 className="mt-16 font-display text-lg font-bold tracking-wider">FROM WONTCHANGE</h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {brandPosts.map((post) => (
          <article key={post.id} className="border border-border bg-card">
            <img src={post.image} alt={post.alt} loading="lazy" className="aspect-[4/5] w-full object-cover" />
            <div className="p-4">
              <p className="text-[11px] text-muted-foreground">{post.user}</p>
              <p className="mt-2 text-sm">{post.caption}</p>
              <Link to="/shop" className="mt-4 inline-block border border-border px-3 py-1.5 text-[10px] tracking-wider">SHOP</Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
