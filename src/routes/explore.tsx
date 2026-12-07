import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { feedQuery, trendingQuery } from "@/lib/posts";
import { explorePeopleQuery } from "@/lib/profiles";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ExploreCollections, SaveExplorePhoto } from "@/components/ExploreCollections";
import { useUser } from "@/lib/session";
import { PostCard } from "@/components/PostCard";

export const Route = createFileRoute("/explore")({
  head: () => ({ meta: [{ title: "Explore — WONTCHANGE" }] }),
  component: Explore,
});

function Explore() {
  const { user } = useUser();
  const [collectionId, setCollectionId] = useState("");
  useEffect(() => { setCollectionId(""); }, [user?.id]);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const posts = useQuery(feedQuery(tag ? { tag } : {}));
  const trending = useQuery(trendingQuery());
  const peopleMode = search.trim().startsWith("@");
  const term = peopleMode ? search.trim().slice(1).trim().toLowerCase() : "";
  const [requestedName, setRequestedName] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setRequestedName(term), 250);
    return () => window.clearTimeout(timer);
  }, [term]);
  const people = useQuery(explorePeopleQuery(requestedName));
  return (
    <main className="dark relative isolate mx-auto max-w-6xl px-3 py-5 text-white sm:px-12 sm:py-8" data-testid="explore-capsule-page">
      <div aria-hidden="true" data-testid="explore-blur-backdrop" className="pointer-events-none fixed inset-0 -z-10 bg-black/90 backdrop-blur-xl" />
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-5xl">EXPLORE.</h1>
      <form className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (peopleMode) { setRequestedName(term); return; } setTag(search.trim().replace(/^#/, "").toLowerCase().slice(0, 40)); }}>
        <input aria-label="Search hashtags or people" placeholder="Search #tags or @people" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={41} className="min-w-0 flex-1 rounded-full border border-white/30 bg-black/60 px-4 py-2 text-sm text-white placeholder:text-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" />
        <button className="rounded-full border border-white/30 bg-white/10 px-4 py-2 text-xs font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" type="submit">SEARCH</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {(trending.data ?? []).map(t => <Link key={t.tag} to="/tag/$tag" params={{tag:t.tag}} className="rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-xs text-white">#{t.tag} · {t.count}</Link>)}
      </div>
      {peopleMode && (
        <section className="mt-6" aria-live="polite">
          <h2 className="font-display font-bold">PEOPLE</h2>
          {!term && <p className="mt-2 text-sm text-white/70">Enter a name or username.</p>}
          {term && (term !== requestedName || people.isPending) && <p className="mt-2 text-sm">Searching…</p>}
          {term && term === requestedName && people.isError && (
            <button type="button" className="mt-2 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-sm" onClick={() => void people.refetch()}>
              Could not load people. Try again.
            </button>
          )}
          {term && term === requestedName && people.isSuccess && (
            people.data.length ? people.data.map((member) => (
              <Link key={member.id} to="/u/$username" params={{ username: member.username }} className="mt-2 flex items-center gap-3 rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                <ProfileAvatar src={member.avatar_url} name={member.display_name || member.username} />
                <span>{member.display_name || member.username} <span className="text-white/70">@{member.username}</span></span>
              </Link>
            )) : <p className="mt-2 text-sm text-white/70">No people found.</p>
          )}
        </section>
      )}
      {user && <ExploreCollections userId={user.id} selectedId={collectionId} onSelect={setCollectionId} />}
      <h2 className="mt-8 font-display text-lg font-bold">{tag ? "#" + tag : "DISCOVER POSTS"}</h2>
      {tag && <button type="button" className="mt-2 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" onClick={() => {setTag("");setSearch("");}}>CLEAR SEARCH</button>}
      {posts.isPending && <p className="mt-4 text-sm">Loading posts…</p>}
      {posts.isError && <button className="mt-4 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-sm" onClick={() => void posts.refetch()}>Could not load posts. Try again.</button>}
      {posts.isSuccess && !posts.data.length && <p className="mt-4 text-sm text-white/70">No posts found.</p>}
      <div className="mt-5 columns-2 gap-3 sm:columns-2 lg:columns-3">
        {(posts.data ?? []).map((post, index) => (
          <div key={post.id} className="mb-3 break-inside-avoid">
            <PostCard post={post} eager={index < 3} />
            {user && collectionId && post.media_type === "image" && post.media_url && (
              <SaveExplorePhoto key={collectionId} userId={user.id} collectionId={collectionId} postId={post.id} />
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
