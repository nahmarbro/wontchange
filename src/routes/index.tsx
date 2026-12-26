import { useUnblocked } from "@/lib/blocks";
import { createFileRoute, Link, redirect, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery, useSuspenseInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { nobodyHere, toDownloadPage } from "@/lib/front-door";
import { posts as brandPosts } from "@/lib/catalog";
import { friendStoriesQuery, pagedFeedQuery, pinnedPostQuery, spotlightQuery, storiesQuery, trendingQuery } from "@/lib/posts";
import { useUser } from "@/lib/session";
import { profileByIdQuery } from "@/lib/profiles";
import { Pin, Plus } from "lucide-react";
import { ProfileAvatar } from "@/components/ProfileBits";
import { PostCard } from "@/components/PostCard";
import { ChristmasCard } from "@/components/Christmas";
import { NewYearCard } from "@/components/NewYear";
import { SpotlightLabel } from "@/components/StaffPicks";
import { Composer } from "@/components/Composer";
import { StoriesBar } from "@/components/StoriesBar";
import { LivePanel } from "@/components/Live";
import { NextPlan } from "@/components/Plans";
import { TurnOnAlerts } from "@/components/TurnOnAlerts";
import { DailyQuestion } from "@/components/DailyQuestion";
import { DailyDrop } from "@/components/DailyDrop";
import { circleFirst, circleQuery, circleSet } from "@/lib/circle";
import { InstallPrompt } from "@/components/InstallPrompt";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Feed — WONTCHANGE" },
      { name: "description", content: "An 18+ place for friends and clothes. Share photos, videos, stories and music." },
      { property: "og:title", content: "The Feed — WONTCHANGE" },
      { property: "og:description", content: "An 18+ place for friends and clothes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  // The front door: people who aren't signed in start at the download page on a computer, or the sign in page on a phone. Every other page still opens from its own link.
  beforeLoad: async () => {
    if (typeof window === "undefined" || !(await nobodyHere())) return;
    if (toDownloadPage()) await new Promise(() => {}); // The browser is leaving, so don't draw the feed.
    throw redirect({ to: "/auth", replace: true });
  },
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

// A title with a thin line running off to the edge.
const heading = "flex items-center gap-4 font-display text-base font-bold tracking-wider after:h-px after:flex-1 after:bg-border";

function Feed() {
  const { user } = useUser();
  const { data: profile } = useQuery({ ...profileByIdQuery(user?.id ?? ""), enabled: !!user });
  const feed = useSuspenseInfiniteQuery(pagedFeedQuery());
  const { blocked, keep } = useUnblocked();
  const picked = useQuery(spotlightQuery()).data, spotlight = picked && blocked.has(picked.author.id) ? null : picked;
  const pinned = keep(useQuery(pinnedPostQuery()).data ?? [], (p) => p.author.id).filter((p) => p.id !== spotlight?.id);
  const posts = keep(feed.data.pages.flat(), (p) => p.author.id).filter((p) => p.id !== spotlight?.id && !pinned.some((x) => x.id === p.id));
  const { data: publicStories } = useSuspenseQuery(storiesQuery());
  const friendStories = useQuery(friendStoriesQuery(user?.id ?? ""));
  const circle = useQuery(circleQuery(user?.id ?? "")).data;
  const stories = circleFirst(keep([...(friendStories.data ?? []), ...publicStories], (s) => s.author.id), circleSet(circle, "id"), (s) => s.author.id);
  const { data: trending } = useSuspenseQuery(trendingQuery());
  const [composing, setComposing] = useState(false);
  const navigate = useNavigate();
  useEffect(() => { void nobodyHere().then((yes) => { if (yes && !toDownloadPage()) void navigate({ to: "/auth", replace: true }); }, () => undefined); }, [navigate]);

  return (
    <main className="mx-auto max-w-6xl px-4 pb-8 pt-5 sm:px-12 sm:py-10">
      <h1 className="font-display whitespace-nowrap text-[clamp(1.75rem,10vw,4.5rem)] font-extrabold leading-none tracking-tight">THE FEED.</h1>
      <p className="mt-1.5 text-xs text-muted-foreground sm:mt-3 sm:text-sm">A place for friends. A place for clothes. A place where everyone is welcome.</p>
      <InstallPrompt />

      {user ? (
        <div className="mt-4 flex max-w-xl items-center gap-3">
          {profile?.username && (
            <Link to="/u/$username" params={{ username: profile.username }} aria-label="My public profile" className="shrink-0 transition-transform active:scale-95"><ProfileAvatar src={profile.avatar_url} name={profile.display_name || profile.username} className="size-12" /></Link>
          )}
          <button type="button" aria-label={composing ? "Close" : "Create a post or story"} aria-expanded={composing} onClick={() => setComposing((v) => !v)} className="flex h-12 min-w-0 flex-1 items-center justify-between gap-3 rounded-full border border-border bg-card pl-5 pr-1.5 text-left transition-[border-color,transform] hover:border-foreground active:scale-[0.99]">
            <span className="truncate text-sm text-muted-foreground">{composing ? "Close" : "Post a fit or a story"}</span>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Plus aria-hidden className={`size-5 transition-transform duration-300 ${composing ? "rotate-45" : ""}`} /></span>
          </button>
        </div>
      ) : (
        <Link to="/auth" className="mt-8 inline-block rounded-full bg-primary px-5 py-3.5 text-xs font-bold tracking-wider text-primary-foreground">SIGN IN TO POST</Link>
      )}
      {composing && user && <div className="mt-6"><Composer userId={user.id} onDone={() => setComposing(false)} /></div>}

      <ChristmasCard userId={user?.id ?? null} />
      <NewYearCard me={user && profile ? profile : null} />
      {user && <TurnOnAlerts />}
      {user && <LivePanel userId={user.id} />}
      {user && <NextPlan userId={user.id} />}
      <StoriesBar stories={stories} currentUserId={user?.id} />
      {user && <DailyQuestion userId={user.id} />}
      {user && <DailyDrop userId={user.id} />}

      {trending.length > 0 && (
        <section className="mt-6">
          <h2 className={heading}>TRENDING</h2>
          <div className="wc-feed-row -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            {trending.map((t) => (
              <Link key={t.tag} to="/tag/$tag" params={{ tag: t.tag }} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-medium transition-colors hover:border-foreground">
                #{t.tag} <span className="text-muted-foreground">{t.count}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <h2 className={`mt-7 ${heading}`}>RECENT FITS</h2>
      <div className="mt-4 columns-1 gap-4 sm:columns-2 lg:columns-3" data-testid="masonry-feed">
        {spotlight && <div className="break-inside-avoid"><SpotlightLabel /><PostCard post={spotlight} eager feedSound masonry /></div>}
        {pinned.map((p) => <div key={p.id} className="break-inside-avoid"><p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-muted-foreground"><Pin aria-hidden className="size-3.5" />Pinned</p><PostCard post={p} eager feedSound masonry /></div>)}
        {posts.map((p, i) => <PostCard key={p.id} post={p} eager={i < 3} feedSound masonry />)}
      </div>

      {(feed.hasNextPage || feed.isFetchNextPageError) && (
        <div className="mt-6 text-center">
          <button
            type="button"
            disabled={feed.isFetching}
            onClick={() => void feed.fetchNextPage()}
            className="min-h-12 rounded-full border border-border px-7 text-xs font-bold tracking-wider transition-[transform,border-color] hover:border-foreground active:scale-95 disabled:opacity-50"
          >
            {feed.isFetchingNextPage ? "LOADING…" : feed.isFetchNextPageError ? "TRY LOADING OLDER POSTS AGAIN" : "LOAD OLDER POSTS"}
          </button>
        </div>
      )}

      <h2 className={`mt-16 ${heading}`}>FROM WONTCHANGE</h2>
      <div className="wc-feed-row -mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 [scroll-padding-inline:1rem] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:px-0 lg:grid-cols-3">
        {brandPosts.map((post) => (
          <article key={post.id} className="relative w-[78%] shrink-0 snap-start overflow-hidden rounded-2xl border border-border bg-card sm:w-auto">
            <img src={post.image} alt={post.alt} loading="lazy" className="aspect-[4/5] w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 pt-16 text-white">
              <p className="text-xs text-white/80">{post.user}</p>
              <p className="mt-1 text-sm font-bold">{post.caption}</p>
              <Link to="/shop" className="mt-3 inline-flex min-h-9 items-center rounded-full bg-white px-5 text-xs font-bold tracking-wider text-black">SHOP</Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
