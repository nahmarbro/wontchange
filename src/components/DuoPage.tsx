import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useDuoRefresh } from "@/components/Duos";
import { PostCard } from "@/components/PostCard";
import { ProfileAvatar } from "@/components/ProfileBits";
import { smallButton } from "@/components/ProfileMinds";
import { LinkedSongPill, SongPill } from "@/components/SongPill";
import { endDuo, type Duo } from "@/lib/duos.functions";
import { lasted } from "@/lib/minds";
import { feedQuery, profileExtrasQuery } from "@/lib/posts";
import { profileQuery } from "@/lib/profiles";

function useMember(username: string) {
  const profile = useQuery(profileQuery(username)).data;
  const extras = useQuery(profileExtrasQuery(username)).data;
  const posts = useQuery(feedQuery({ username }));
  return { username, name: profile?.display_name || username, avatar: profile?.avatar_url ?? null, bg: extras?.appearance?.background ?? profile?.theme_bg ?? "#111111", extras, posts };
}

/** Two profiles as one page: each person's look on their half, both songs, and everyone's posts together. */
export function DuoPage({ duo, userId }: { duo: Duo; userId: string | null }) {
  const a = useMember(duo.members[0]!.username), b = useMember(duo.members[1]!.username);
  const both = [a, b];
  const [leaving, setLeaving] = useState(false);
  const refresh = useDuoRefresh();
  const leave = useMutation({
    mutationFn: () => endDuo({ data: { id: duo.id } }),
    onSuccess: () => { toast.success("You left the duo."); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."),
  });
  const mine = duo.members.some((m) => m.id === userId);
  const posts = both.flatMap((m) => m.posts.data ?? []).sort((x, y) => y.created_at.localeCompare(x.created_at));
  return (
    <div className="dark relative isolate min-h-screen bg-background text-foreground">
      <div aria-hidden="true" className="pointer-events-none sticky top-0 -z-10 -mb-[100dvh] grid h-dvh grid-cols-2 overflow-hidden">
        {both.map((m) => (
          <div key={m.username} className="relative overflow-hidden" style={{ backgroundColor: m.bg }}>
            {m.extras?.background_url && <img src={m.extras.background_url} alt="" className="absolute inset-0 size-full object-cover" />}
          </div>
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/60 to-black/85" />
      </div>
      <main className="mx-auto max-w-5xl px-5 py-14 sm:px-12">
        <div className="flex justify-center -space-x-5">
          {both.map((m) => <Link key={m.username} to="/u/$username" params={{ username: m.username }} aria-label={`@${m.username}'s profile`} className="rounded-full ring-4 ring-black/60"><ProfileAvatar src={m.avatar} name={m.name} className="size-28 text-3xl" /></Link>)}
        </div>
        <h1 className="mt-6 break-words text-center font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">{duo.name}</h1>
        <p className="mt-2 break-words text-center text-sm text-foreground/80">
          <Link to="/u/$username" params={{ username: a.username }} className="font-bold">@{a.username}</Link> and <Link to="/u/$username" params={{ username: b.username }} className="font-bold">@{b.username}</Link>, a duo for {lasted(duo.started_at)}
        </p>
        <div className="mx-auto mt-6 grid max-w-md justify-items-center gap-1">
          {both.map((m) => (
            <div key={m.username} className="max-w-full">
              {m.extras?.music_url && <SongPill url={m.extras.music_url} title={m.extras.music_title} art={m.avatar} />}
              {!m.extras?.music_url && m.extras?.music_link && <LinkedSongPill link={m.extras.music_link} art={m.avatar} />}
            </div>
          ))}
        </div>
        {posts.length > 0 && <div className="mt-10 columns-1 gap-4 sm:columns-2 lg:columns-3">{posts.map((post, i) => <PostCard key={post.id} post={post} eager={i < 3} masonry />)}</div>}
        {!posts.length && <p className="mt-10 text-center text-sm text-foreground/80">{both.some((m) => m.posts.isPending) ? "Loading posts…" : "No posts yet."}</p>}
        {mine && (
          <div className="mt-12 flex flex-wrap items-center justify-center gap-2 text-sm">
            {!leaving ? <button type="button" onClick={() => setLeaving(true)} className="text-xs text-foreground/80 underline">Leave this duo</button> : <>
              This page goes away for both of you.
              <button type="button" disabled={leave.isPending} onClick={() => leave.mutate()} className={smallButton}>LEAVE</button>
              <button type="button" disabled={leave.isPending} onClick={() => setLeaving(false)} className={smallButton}>STAY</button>
            </>}
          </div>
        )}
      </main>
    </div>
  );
}
