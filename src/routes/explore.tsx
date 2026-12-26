import { useUnblocked } from "@/lib/blocks";
import { BlurCover } from "@/components/BlurCover";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Play, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { exploreFeedQuery, trendingQuery } from "@/lib/posts";
import type { FeedPost } from "@/lib/posts.server";
import { explorePeopleQuery } from "@/lib/profiles";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ExploreCollections, SaveExplorePhoto } from "@/components/ExploreCollections";
import { useUser } from "@/lib/session";
import { PostCard } from "@/components/PostCard";

export const Route = createFileRoute("/explore")({
  head: () => ({ meta: [{ title: "Explore — WONTCHANGE" }] }),
  component: Explore,
});

type Tile = Pick<FeedPost, "id" | "caption" | "media_url" | "media_type" | "author" | "blur">;

/** One square-ish picture in the mosaic. Every tenth tile is a big 2x2 feature, like a discovery grid. */
function PostTile({ post, featured, onOpen }: { post: Tile; featured: boolean; onOpen: () => void }) {
  const name = post.author?.username ?? "member";
  const [broken, setBroken] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Open post by @${name}`}
      onClick={onOpen}
      className={`group relative block overflow-hidden bg-white/10 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${featured ? "col-span-2 row-span-2" : "aspect-[3/4]"}`}
    >
      <span className="absolute inset-0 block"><BlurCover post={post.media_url && !broken ? post : {}} small>
      {post.media_url && !broken && post.media_type === "video" ? (
        <>
          <video src={post.media_url.includes("#") ? post.media_url : `${post.media_url}#t=0.001`} muted playsInline preload="metadata" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
          <Play aria-hidden="true" className="absolute right-2 top-2 h-5 w-5 fill-white text-white drop-shadow" />
        </>
      ) : post.media_url && !broken ? (
        <img src={post.media_url} alt="" loading="lazy" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-white/15 to-white/5 p-3 text-center text-sm font-semibold leading-snug">
          <span className="line-clamp-6">{post.caption || "Post"}</span>
        </span>
      )}
      </BlurCover></span>
    </button>
  );
}

function Explore() {
  const { user } = useUser();
  const [collectionId, setCollectionId] = useState("");
  useEffect(() => { setCollectionId(""); }, [user?.id]);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [words, setWords] = useState("");
  const posts = useInfiniteQuery(exploreFeedQuery(tag, words));
  const { keep } = useUnblocked();
  const items = useMemo(() => {
    const seen = new Set<string>();
    return keep(posts.data?.pages.flat() ?? [], (post) => post.author?.id).filter((post) => (seen.has(post.id) ? false : (seen.add(post.id), true)));
  }, [posts.data, keep]);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = posts;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    }, { rootMargin: "800px" });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);
  const trending = useQuery(trendingQuery());
  const peopleMode = search.trim().startsWith("@");
  const term = peopleMode ? search.trim().slice(1).trim().toLowerCase() : "";
  const [requestedName, setRequestedName] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setRequestedName(term), 250);
    return () => window.clearTimeout(timer);
  }, [term]);
  const people = useQuery(explorePeopleQuery(requestedName));
  const [openId, setOpenId] = useState("");
  const openPost = items.find((post) => post.id === openId);
  useEffect(() => {
    if (!openId) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpenId(""); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId]);
  return (
    <main className="dark relative isolate mx-auto max-w-4xl pb-24 pt-3 text-white sm:px-6 sm:pt-6" data-testid="explore-capsule-page">
      <div aria-hidden="true" data-testid="explore-blur-backdrop" className="pointer-events-none fixed inset-0 -z-10 bg-[color:var(--wc-explore-backdrop,rgba(0,0,0,0.9))] backdrop-blur-xl" />
      <h1 className="sr-only">Explore</h1>
      <form className="mx-3 flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 focus-within:border-white" onSubmit={(e) => { e.preventDefault(); if (peopleMode) { setRequestedName(term); return; } const typed = search.trim(); if (typed.startsWith("#")) { setWords(""); setTag(typed.replace(/^#/, "").toLowerCase().slice(0, 40)); } else { setTag(""); setWords(typed.length >= 2 ? typed.slice(0, 40) : ""); } }}>
        <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-white/70" />
        <input aria-label="Search hashtags or people" placeholder="Search words, #tags or @people" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={41} className="min-w-0 flex-1 rounded-full bg-transparent py-1 text-base text-white outline-none placeholder:text-white/70" />
        <button aria-label="SEARCH" className="rounded-full border border-white/30 bg-white/10 px-3 py-1 text-xs font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" type="submit">GO</button>
      </form>
      <div className="mt-3 flex gap-2 overflow-x-auto whitespace-nowrap px-3 pb-1" aria-label="Trending tags">
        <button type="button" aria-pressed={!tag && !words} onClick={() => { setTag(""); setWords(""); setSearch(""); }} className={`rounded-full border px-4 py-1.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${!tag && !words ? "border-white bg-white/20" : "border-white/30 bg-white/5"}`}>For you</button>
        {(trending.data ?? []).map(t => <Link key={t.tag} to="/tag/$tag" params={{tag:t.tag}} className="rounded-full border border-white/30 bg-white/5 px-4 py-1.5 text-sm text-white">#{t.tag} · {t.count}</Link>)}
      </div>
      {peopleMode && (
        <section className="mt-6 px-3" aria-live="polite">
          <h2 className="font-display font-bold">PEOPLE</h2>
          {!term && <p className="mt-2 text-sm text-white/70">Enter a name or username.</p>}
          {term && (term !== requestedName || people.isPending) && <p className="mt-2 text-sm">Searching…</p>}
          {term && term === requestedName && people.isError && (
            <button type="button" className="mt-2 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-sm" onClick={() => void people.refetch()}>
              Could not load people. Try again.
            </button>
          )}
          {term && term === requestedName && people.isSuccess && (
            keep(people.data, (member) => member.id).length ? keep(people.data, (member) => member.id).map((member) => (
              <Link key={member.id} to="/u/$username" params={{ username: member.username }} className="mt-2 flex items-center gap-3 rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                <ProfileAvatar src={member.avatar_url} name={member.display_name || member.username} />
                <span>{member.display_name || member.username} <span className="text-white/70">@{member.username}</span></span>
              </Link>
            )) : <p className="mt-2 text-sm text-white/70">No people found.</p>
          )}
        </section>
      )}
      {user && <div className="px-3"><ExploreCollections userId={user.id} selectedId={collectionId} onSelect={setCollectionId} /></div>}
      <h2 className={tag || words ? "mt-6 px-3 font-display text-lg font-bold" : "sr-only"}>{tag ? "#" + tag : words ? `“${words}”` : "DISCOVER POSTS"}</h2>
      {(tag || words) && <button type="button" className="ml-3 mt-2 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" onClick={() => {setTag("");setWords("");setSearch("");}}>CLEAR SEARCH</button>}
      {posts.isPending && <p className="mt-4 px-3 text-sm">Loading posts…</p>}
      {posts.isError && <button className="ml-3 mt-4 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-sm" onClick={() => void posts.refetch()}>Could not load posts. Try again.</button>}
      {posts.isSuccess && !items.length && <p className="mt-4 px-3 text-sm text-white/70">No posts found.</p>}
      <div className="mt-3 grid grid-cols-3 gap-0.5 [grid-auto-flow:dense]" data-testid="explore-mosaic">
        {items.map((post, index) => (
          <PostTile key={post.id} post={post} featured={index % 10 === 0} onOpen={() => setOpenId(post.id)} />
        ))}
      </div>
      {(posts.hasNextPage || posts.isFetchNextPageError) && (
        <div ref={sentinel} className="mt-4 text-center">
          <button type="button" disabled={posts.isFetchingNextPage} onClick={() => void posts.fetchNextPage()} className="rounded-full border border-white/30 bg-white/10 px-5 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50">
            {posts.isFetchingNextPage ? "Loading…" : posts.isFetchNextPageError ? "Try loading more again" : "Load more"}
          </button>
        </div>
      )}
      {openPost && (
        <div role="dialog" aria-modal="true" aria-label="Post" className="fixed inset-0 z-50 overflow-y-auto bg-black/90 p-3 backdrop-blur-sm" onClick={() => setOpenId("")}>
          <div className="mx-auto max-w-md" onClick={(event) => event.stopPropagation()}>
            <button type="button" aria-label="Close post" onClick={() => setOpenId("")} className="mb-2 ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
            <PostCard post={openPost} eager />
            {user && collectionId && openPost.media_type === "image" && openPost.media_url && (
              <SaveExplorePhoto key={collectionId} userId={user.id} collectionId={collectionId} postId={openPost.id} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
