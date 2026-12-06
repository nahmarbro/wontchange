import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { feedQuery, trendingQuery } from "@/lib/posts";
import { membersQuery } from "@/lib/profiles";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ProfilePinBoard } from "@/components/wontchange-v6-profile";
import { useUser } from "@/lib/session";
import { PostCard } from "@/components/PostCard";

export const Route = createFileRoute("/explore")({
  head: () => ({ meta: [{ title: "Explore — WONTCHANGE" }] }),
  component: Explore,
});

function Explore() {
  const { user } = useUser();
  const [pinOwner, setPinOwner] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const posts = useQuery(feedQuery(tag ? { tag } : {}));
  const trending = useQuery(trendingQuery());
  const peopleMode = search.trim().startsWith("@");
  const members = useQuery({...membersQuery(), enabled: peopleMode});
  const term = search.trim().slice(1).toLowerCase();
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-12">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">EXPLORE.</h1>
      <form className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (peopleMode) return; setTag(search.trim().replace(/^#/, "").toLowerCase().slice(0, 40)); }}>
        <input aria-label="Search hashtags or people" placeholder="Search #tags or @people" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={41} className="min-w-0 flex-1 border border-border bg-background px-3 py-2 text-sm" />
        <button className="border border-border px-3 text-xs font-bold" type="submit">SEARCH</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {(trending.data ?? []).map(t => <Link key={t.tag} to="/tag/$tag" params={{tag:t.tag}} className="rounded-full border border-border px-3 py-1.5 text-xs">#{t.tag} · {t.count}</Link>)}
      </div>
      {peopleMode && <section className="mt-6"><h2 className="font-display font-bold">PEOPLE</h2>{members.isPending && <p>Loading people…</p>}{members.isError && <p>Could not load people.</p>}{(members.data ?? []).filter(m => m.username.toLowerCase().includes(term) || (m.display_name || "").toLowerCase().includes(term)).slice(0,20).map(m => <div key={m.id}><Link to="/u/$username" params={{username:m.username}} className="mt-2 flex items-center gap-3 border border-border p-3"><ProfileAvatar src={m.avatar_url} name={m.display_name || m.username} className="size-10"/><span>@{m.username}</span></Link><button type="button" className="mt-1 text-xs underline" onClick={() => setPinOwner(pinOwner === m.id ? null : m.id)}>{pinOwner === m.id ? "HIDE PINS" : "VIEW PINS"}</button>{pinOwner === m.id && <ProfilePinBoard profileUserId={m.id} currentUserId={user?.id ?? null}/>}</div>)}</section>}
      <h2 className="mt-8 font-display text-lg font-bold">{tag ? "#" + tag : "DISCOVER POSTS"}</h2>
      {tag && <button type="button" className="mt-2 text-xs underline" onClick={() => {setTag("");setSearch("");}}>CLEAR SEARCH</button>}
      {posts.isPending && <p className="mt-4 text-sm">Loading posts…</p>}
      {posts.isError && <button className="mt-4 text-sm underline" onClick={() => void posts.refetch()}>Could not load posts. Try again.</button>}
      {posts.isSuccess && !posts.data.length && <p className="mt-4 text-sm text-muted-foreground">No posts found.</p>}
      <div className="mt-5 columns-1 gap-3 sm:columns-2 lg:columns-3">
        {(posts.data ?? []).map((p,i) => <div key={p.id} className="mb-3 break-inside-avoid"><PostCard post={p} eager={i<3}/></div>)}
      </div>
    </main>
  );
}
