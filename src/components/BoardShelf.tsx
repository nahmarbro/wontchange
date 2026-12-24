import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Globe, Lock, Share } from "lucide-react";
import { toast } from "sonner";
import { PostCard } from "@/components/PostCard";
import { PostFill } from "@/components/PostPeek";
import { ProfileAvatar } from "@/components/ProfileBits";
import { boardsKey } from "@/components/SaveToBoard";
import { liveAvatar } from "@/components/useLiveRoom";
import { supabase } from "@/integrations/supabase/client";
import { boardListQuery, boardRpc, everyonesPinsQuery, openBoardQuery } from "@/lib/public-boards";

const Loading = () => <div role="status" aria-label="Loading" className="wc-tg-wait mt-5 h-64 rounded-3xl bg-card" />;
const columns = "mt-5 columns-1 gap-4 sm:columns-2 lg:columns-3";

/** Boards as little collages. Everybody's, or one person's. */
export function BoardShelf({ owner = null, viewer, empty }: { owner?: string | null; viewer: string | null; empty: string }) {
  const boards = useQuery(boardListQuery(owner, viewer));
  if (boards.isPending) return <Loading />;
  if (boards.isError) return <p role="alert" className="mt-5 text-sm">Couldn't load the boards. Try again in a moment.</p>;
  if (!boards.data.length) return <p className="mt-5 rounded-2xl border-2 border-dashed border-border p-8 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-3">
      {boards.data.map((b) => (
        <li key={b.id} className="min-w-0">
          <Link to="/boards" search={{ board: b.id }} aria-label={`${b.name}, a board by @${b.username} with ${b.count} ${b.count === 1 ? "post" : "posts"}`} className="wc-board relative block aspect-[4/5]">
            {/* The ones behind peek out, and fan open under a finger or pointer. */}
            {[2, 1, 0].map((n) => b.cover[n] && <span key={n} aria-hidden className={`wc-board-card wc-board-${n} absolute inset-0 overflow-hidden rounded-2xl border-2 border-background bg-card`}><PostFill post={b.cover[n]!} /></span>)}
            {!b.cover.length && <span aria-hidden className="absolute inset-0 grid place-items-center rounded-2xl border-2 border-dashed border-border text-sm text-muted-foreground">Empty</span>}
          </Link>
          <p className="mt-3 flex items-center gap-1.5 font-display text-base font-extrabold leading-tight"><span className="truncate">{b.name}</span>{!b.public && <Lock aria-label="Only you can see this" className="size-3.5 shrink-0" />}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {!owner && <Link to="/u/$username" params={{ username: b.username }} className="flex min-w-0 items-center gap-1.5 text-foreground"><ProfileAvatar src={liveAvatar(b.avatar_url)} name={b.username} className="size-5 text-[9px]" /><span className="truncate">@{b.username}</span></Link>}
            <span className="shrink-0">{b.count} {b.count === 1 ? "post" : "posts"}</span>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** One board, open. Its owner can hide it or delete it here. */
export function BoardOpen({ id, viewer, onDeleted }: { id: string; viewer: string | null; onDeleted: () => void }) {
  const qc = useQueryClient();
  const board = useQuery(openBoardQuery(id, viewer));
  const [sure, setSure] = useState(false);
  const refresh = () => { for (const key of ["public-boards", "public-board"]) void qc.invalidateQueries({ queryKey: [key] }); void qc.invalidateQueries({ queryKey: boardsKey }); };
  const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
  const show = useMutation({ mutationFn: (on: boolean) => boardRpc("wc83_board_public", { p_board: id, p_on: on }), onSuccess: (_r, on) => { toast.success(on ? "Everyone can see this board." : "Only you can see this board."); refresh(); }, onError: problem });
  const remove = useMutation({ mutationFn: async () => { const r = await supabase.rpc("wc65_delete_board", { p_board: id }); if (r.error) throw new Error(r.error.message); }, onSuccess: () => { refresh(); onDeleted(); }, onError: problem });
  async function share() {
    const url = `${window.location.origin}/boards?board=${id}`;
    if (typeof navigator.share === "function") { await navigator.share({ title: board.data?.name, url }).catch(() => undefined); return; }
    try { await navigator.clipboard.writeText(url); toast.success("Link copied."); } catch { toast.error("Couldn't copy the link."); }
  }
  const pill = "inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-xs font-bold transition-transform active:scale-95 disabled:opacity-40";
  const b = board.data;
  return (
    <section>
      <Link to="/boards" className={pill}><ArrowLeft aria-hidden className="size-4" />All boards</Link>
      {board.isPending && <Loading />}
      {board.isError && <p role="alert" className="mt-5 text-sm">Couldn't load this board. Try again in a moment.</p>}
      {b === null && <p className="mt-6 text-sm text-muted-foreground">This board is private or gone.</p>}
      {b && <>
        <h1 className="mt-6 break-words font-display text-4xl font-extrabold leading-none tracking-tight sm:text-6xl">{b.name}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Link to="/u/$username" params={{ username: b.username }} className="mr-2 flex items-center gap-2 text-sm font-bold"><ProfileAvatar src={liveAvatar(b.avatar_url)} name={b.username} className="size-8 text-xs" />@{b.username}</Link>
          {b.public && <button type="button" onClick={() => void share()} className={pill}><Share aria-hidden className="size-4" />Share</button>}
          {b.owner === viewer && <button type="button" role="switch" aria-checked={b.public} aria-label="Everyone can see this board" disabled={show.isPending} onClick={() => show.mutate(!b.public)} className={pill}>{b.public ? <Globe aria-hidden className="size-4" /> : <Lock aria-hidden className="size-4" />}{b.public ? "Everyone" : "Only me"}</button>}
          {b.owner === viewer && (sure ? <><button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={`${pill} border-destructive text-destructive`}>Yes, delete it</button><button type="button" onClick={() => setSure(false)} className={pill}>Keep it</button></> : <button type="button" onClick={() => setSure(true)} className={pill}>Delete</button>)}
        </div>
        {!b.list.length && <p className="mt-6 text-sm text-muted-foreground">Nothing on this board yet.</p>}
        <div className={columns}>{b.list.map((post, i) => <PostCard key={post.id} post={post} eager={i < 3} masonry />)}</div>
      </>}
    </section>
  );
}

/** What people have been pinning lately. */
export function EveryonesPins({ viewer }: { viewer: string | null }) {
  const pins = useQuery(everyonesPinsQuery(viewer));
  if (pins.isPending) return <Loading />;
  if (pins.isError) return <p role="alert" className="mt-5 text-sm">Couldn't load the pins. Try again in a moment.</p>;
  if (!pins.data.length) return <p className="mt-5 text-sm text-muted-foreground">Nobody has pinned anything yet.</p>;
  return (
    <div className={columns}>
      {pins.data.map((p, i) => (
        <div key={p.post.id} className="break-inside-avoid">
          <p className="mb-2 truncate text-xs text-muted-foreground">Pinned by <Link to="/u/$username" params={{ username: p.username }} className="font-bold text-foreground">@{p.username}</Link>{p.more > 0 && ` and ${p.more} more`}</p>
          <PostCard post={p.post} eager={i < 3} masonry />
        </div>
      ))}
    </div>
  );
}
