import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Crown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { MusicBar, PostMedia } from "@/components/PostCard";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ago } from "@/lib/ago";
import { said, waiting, type Board, type Item, type Queue } from "@/lib/backstage";
import { circleRpc as rpc } from "@/lib/circle";
import { pagedFeedQuery } from "@/lib/posts";
import { getModQueue, modAction } from "@/lib/posts.functions";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
const solid = "min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-transform active:scale-95 disabled:opacity-40";
const line = "min-h-11 rounded-full border border-border px-5 text-sm font-bold transition-[border-color,transform] hover:border-foreground active:scale-95 disabled:opacity-40";
const heading = "font-display text-2xl font-extrabold";

const YES = { post: ["approve_post", "Approve"], flag: ["resolve_flag", "Handled"], report: ["resolve_report", "Handled"], song: ["approve_song", "Approve"], server: ["yes", "Open it"] } as const;
const NO = { post: ["remove_post", "Remove"], song: ["reject_song", "Turn down"], server: ["no", "No"], flag: null, report: null } as const;

function Waiting({ item, holder, mine, busy, onClaim, onDo, children }: { item: Item; holder: string | null; mine: boolean; busy: boolean; onClaim: (on: boolean) => void; onDo: (action: string) => void; children?: React.ReactNode }) {
  const taken = !!holder && !mine, yes = item.picture ? (["approve_picture", "Approve"] as const) : YES[item.kind], no = item.picture ? (["reject_picture", "Turn down"] as const) : NO[item.kind];
  return (
    <li className={`rounded-3xl border p-5 ${item.urgent ? "border-[#ff4d5e]" : "border-border"} bg-card`}>
      <p className="flex flex-wrap items-baseline gap-x-2"><strong className="font-display text-lg font-extrabold">{item.title}</strong>{item.urgent && <span className="rounded-full bg-[#c8102e] px-2.5 py-0.5 text-xs font-bold text-white">Serious</span>}{item.at && <time dateTime={item.at} className="text-sm text-muted-foreground">{ago(item.at)}</time>}</p>
      {item.who && <Link to="/u/$username" params={{ username: item.who }} className="text-sm font-bold underline">@{item.who}</Link>}
      {item.words && <p className="mt-2 line-clamp-6 whitespace-pre-wrap break-words text-base">{item.words}</p>}
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {taken ? <p className="text-sm font-bold">@{holder} has this one</p> : mine ? <>
          <button type="button" disabled={busy} onClick={() => onDo(yes[0])} className={solid}>{yes[1]}</button>
          {no && <button type="button" disabled={busy} onClick={() => onDo(no[0])} className={line}>{no[1]}</button>}
          <button type="button" disabled={busy} onClick={() => onClaim(false)} className="min-h-11 px-2 text-sm text-muted-foreground underline">Let go</button>
        </> : <button type="button" disabled={busy} onClick={() => onClaim(true)} className={solid}>I got this</button>}
      </div>
    </li>
  );
}

function Spotlight({ current, onChanged }: { current: string | null; onChanged: () => void }) {
  const feed = useInfiniteQuery(pagedFeedQuery());
  const pick = useMutation({ mutationFn: (post: string | null) => rpc("wc92_pick", { p_post: post }), onSuccess: (_r, post) => { toast.success(post ? "That's today's spotlight." : "Spotlight taken down."); onChanged(); }, onError: problem });
  const [chosen, setChosen] = useState<string | null>(null);
  const posts = (feed.data?.pages.flat() ?? []).filter((p) => p.media_url && p.media_type === "image");
  return (
    <section aria-label="Spotlight">
      <h2 className={heading}>Today's spotlight</h2>
      <p className="mt-2 max-w-lg text-muted-foreground">Pick one fit. It sits at the top of everybody's feed for a day, and they get told. One pick per person a week.</p>
      {current && <button type="button" disabled={pick.isPending} onClick={() => pick.mutate(null)} className="mt-2 min-h-11 text-sm underline">Take today's down</button>}
      {feed.isPending && <div role="status" aria-label="Loading posts" className="wc-tg-wait mt-5 h-56 rounded-3xl bg-card" />}
      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">{posts.map((p) => (
        <li key={p.id} className={`relative overflow-hidden rounded-2xl border-4 ${p.id === current ? "border-[#ffd400]" : chosen === p.id ? "border-foreground" : "border-transparent"}`}>
          <button type="button" aria-label={`Post by @${p.author.username}`} aria-pressed={chosen === p.id} onClick={() => setChosen(chosen === p.id ? null : p.id)} className="block w-full"><img src={p.media_url!} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" /></button>
          <p className="truncate bg-card px-3 py-2 text-sm font-bold">@{p.author.username}</p>
          {p.id === current ? <span className="absolute left-2 top-2 rounded-full bg-[#ffd400] px-3 py-1 text-xs font-bold text-black">Today's</span>
            : chosen === p.id && <button type="button" disabled={pick.isPending} onClick={() => { setChosen(null); pick.mutate(p.id); }} className="absolute inset-x-3 top-3 min-h-11 rounded-full bg-white text-sm font-bold text-black">Pick this one</button>}
        </li>
      ))}</ul>
      {feed.hasNextPage && <button type="button" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()} className={`${line} mx-auto mt-6 block`}>{feed.isFetchingNextPage ? "Loading…" : "Older posts"}</button>}
    </section>
  );
}

function Team({ board }: { board: Board }) {
  return (
    <section aria-label="Mod of the week">
      <div className="rounded-3xl bg-[#ffd400] p-6 text-black sm:p-8">
        <Crown aria-hidden className="size-10" />
        <h2 className="mt-3 break-words font-display text-3xl font-extrabold leading-none sm:text-4xl">{board.crown ? `@${board.crown.username}` : "No crown yet"}</h2>
        <p className="mt-3 text-base font-medium">{board.crown ? `Mod of the week. Handled ${board.crown.n} ${board.crown.n === 1 ? "thing" : "things"} last week, and wears the crown on their profile until Monday.` : "Whoever handles the most by Sunday night wears it next week."}</p>
      </div>
      <h3 className="mt-8 font-display text-xl font-extrabold">This week so far</h3>
      {board.week.length ? <ol className="mt-2 divide-y divide-border">{board.week.map((p, i) => <li key={p.id} className="flex items-center gap-3 py-3"><span className="w-6 text-center font-display text-lg font-extrabold">{i + 1}</span><ProfileAvatar src={p.avatar_url} name={p.name} className="size-11" /><span className="min-w-0 flex-1 truncate font-bold">@{p.username}</span><span className="font-bold tabular-nums">{p.n}</span></li>)}</ol> : <p className="mt-2 text-muted-foreground">Nobody's on the board yet.</p>}
      <p className="mt-3 max-w-lg text-sm text-muted-foreground">Only answering what's waiting counts. Bans and kicks don't, and neither does the owner.</p>
    </section>
  );
}

function Log({ board }: { board: Board }) {
  const [who, setWho] = useState("");
  const names = [...new Set(board.log.flatMap((l) => l.by ?? []))].sort();
  const rows = board.log.filter((l) => !who || l.by === who);
  return (
    <section aria-label="Who did what">
      <h2 className={heading}>Who did what</h2>
      <p className="mt-2 text-muted-foreground">The last 100 things staff and server mods did. Nobody can change or erase these.</p>
      {names.length > 1 && <label className="mt-4 flex items-center gap-3 text-sm font-bold">Show<select value={who} onChange={(e) => setWho(e.target.value)} className="min-h-11 rounded-full border border-border bg-card px-4"><option value="">everybody</option>{names.map((n) => <option key={n} value={n}>@{n}</option>)}</select></label>}
      <ul className="mt-3 divide-y divide-border">{rows.map((l) => <li key={l.id} className="py-3"><p className="break-words"><strong>{l.by ? `@${l.by}` : "Somebody who left"}</strong> {said(l.action)} {l.about && <strong>@{l.about}</strong>} <time dateTime={l.at} title={new Date(l.at).toLocaleString()} className="text-sm text-muted-foreground">{ago(l.at)}</time></p>{l.detail && <p className="mt-0.5 line-clamp-2 break-words text-sm text-muted-foreground">{l.detail}</p>}</li>)}</ul>
      {!rows.length && <p className="mt-4 text-muted-foreground">Nothing yet. It starts from today.</p>}
    </section>
  );
}

const TABS = [["now", "Needs you"], ["spotlight", "Spotlight"], ["team", "Mod of the week"], ["log", "Who did what"]] as const;

export function BackstagePage({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const board = useQuery({ queryKey: ["backstage", userId], queryFn: () => rpc<Board | null>("wc92_board"), refetchInterval: 30_000, retry: 1 });
  const staff = !!board.data;
  const queue = useQuery({ queryKey: ["mod-queue"], queryFn: () => getModQueue(), enabled: staff, refetchInterval: 60_000 });
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("now");
  const refresh = () => { for (const key of ["backstage", "mod-queue", "servers", "spotlight", "feed"]) void qc.invalidateQueries({ queryKey: [key] }); };
  const claim = useMutation({ mutationFn: (v: { item: Item; on: boolean }) => rpc("wc92_claim", { p_kind: v.item.kind, p_item: v.item.id, p_on: v.on }), onSettled: () => void qc.invalidateQueries({ queryKey: ["backstage"] }), onError: problem });
  const work = useMutation({
    mutationFn: async (v: { item: Item; action: string }): Promise<void> => {
      if (v.item.kind === "server") await rpc("wc91_decide", { p_server: v.item.id, p_yes: v.action === "yes" });
      else await modAction({ data: { action: v.action as "approve_post", id: v.item.id } });
    }, onSuccess: refresh, onError: problem,
  });
  if (board.isPending) return <div role="status" aria-label="Loading" className="wc-tg-wait mt-8 h-56 rounded-3xl bg-card" />;
  if (!board.data) return <p className="mt-8 text-muted-foreground">{board.isError ? "Backstage didn't load. Try again in a bit." : "This part is for staff."}</p>;
  const b = board.data, q = queue.data as Queue | undefined, items = waiting(q, b);
  return (
    <>
      <nav aria-label="Backstage" className="wc-feed-row -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1">{TABS.map(([id, name]) => <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)} className={`min-h-11 shrink-0 rounded-full px-5 text-sm font-bold ${tab === id ? "bg-foreground text-background" : "border border-border"}`}>{name}{id === "now" && items.length > 0 && ` ${items.length}`}</button>)}</nav>
      <div className="mt-8">
        {tab === "now" && <section aria-label="Needs you">
          {queue.isPending ? <div role="status" aria-label="Loading what's waiting" className="wc-tg-wait h-40 rounded-3xl bg-card" /> : queue.isError ? <p role="alert">Couldn't load what's waiting. Try again in a bit.</p>
            : items.length ? <ul className="grid gap-3">{items.map((item) => {
              const held = b.claims.find((c) => c.kind === item.kind && c.id === item.id), song = item.kind === "song" ? q?.songs.find((s) => s.id === item.id) : null;
              const post = item.kind === "post" ? queue.data?.pending.find((p) => p.id === item.id) : null;
              return <Waiting key={`${item.kind} ${item.id}`} item={item} holder={held?.username ?? null} mine={held?.user_id === userId} busy={claim.isPending || work.isPending} onClaim={(on) => claim.mutate({ item, on })} onDo={(action) => work.mutate({ item, action })}>
                {held?.user_id === userId && item.picture && <img src={item.picture} alt={item.title} className="mt-3 max-h-80 max-w-full rounded-2xl object-contain" />}
                {held?.user_id === userId && post && <div className="mt-3 max-w-xs overflow-hidden rounded-2xl"><PostMedia post={post} /></div>}
                {held?.user_id === userId && song?.url && <div className="mt-3"><MusicBar full url={song.url} title={song.title} /></div>}
              </Waiting>;
            })}</ul>
            : <div className="rounded-3xl bg-[#8dff6e] p-8 text-black"><Check aria-hidden className="size-10" /><p className="mt-3 font-display text-3xl font-extrabold leading-none">All caught up</p><p className="mt-3 text-base font-medium">Nothing is waiting on staff right now.</p></div>}
          <p className="mt-6 max-w-lg text-sm text-muted-foreground">Tap "I got this" first, so two of you don't do the same one. It's yours for two hours. Anything that harms a child also has to go to the NCMEC CyberTipline at report.cybertip.org.</p>
        </section>}
        {tab === "spotlight" && <Spotlight current={b.spotlight} onChanged={refresh} />}
        {tab === "team" && <Team board={b} />}
        {tab === "log" && <Log board={b} />}
      </div>
      <Link to="/admin" className={`${line} mt-12 inline-flex items-center`}>Open the Safety Center</Link>
    </>
  );
}
