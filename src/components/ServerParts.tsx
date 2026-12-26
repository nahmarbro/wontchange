import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarDays, ChevronUp, Heart, Images, ListOrdered, Megaphone, MessageCircle, Music, Plus, X, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ChannelView, Message, MessageTools, useMessages, Writer } from "@/components/ServerChat";
import { field, line, problem, serverRpc, solid } from "@/components/Servers";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ago } from "@/lib/ago";
import { bySoonest, byVotes, channelName, PARTS, pollShares, songIn, type Channel, type PartKind, type Server, type ServerMessage } from "@/lib/servers";
import { addServerChannel, readServerHome, sayInServer } from "@/lib/servers.functions";

export const PART_ICON: Record<PartKind, LucideIcon> = { talk: MessageCircle, photos: Images, songs: Music, polls: BarChart3, list: ListOrdered, plans: CalendarDays, news: Megaphone };
type View = { channel: Channel; server: Server; userId: string };
type Part = ReturnType<typeof useMessages>;
const canPost = (s: Server) => s.joined && !s.muted_until;
const names = (m: ServerMessage) => <span className="truncate text-sm text-muted-foreground">@{m.by.username}, {ago(m.at)}</span>;

/** What every part but a chat shares: a way to add at the top, then what's in it. */
function Shell({ part, server, add, empty, children }: { part: Part; server: Server; add: ReactNode; empty: string; children: ReactNode }) {
  const { list, newest, more, hasMore } = part;
  return (
    <div className="min-h-[55dvh] pb-24 pt-4">
      {canPost(server) ? add : server.joined ? <p role="status" className="text-sm text-muted-foreground">You're muted here until {new Date(server.muted_until!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p> : null}
      {newest.isPending && <div role="status" aria-label="Loading" className="wc-tg-wait mt-5 h-40 rounded-3xl bg-card" />}
      {newest.isError && !list.length && <p role="alert" className="mt-8 text-center text-sm text-muted-foreground">{newest.error.message}</p>}
      {newest.isSuccess && !list.length && <div className="mt-12 text-center"><p className="font-display text-2xl font-extrabold">Nothing here yet</p><p className="mt-2 text-muted-foreground">{server.joined ? empty : "Join and add the first one."}</p></div>}
      <div className="mt-5">{children}</div>
      {hasMore && <button type="button" disabled={more.isPending} onClick={() => more.mutate(list[0]!.at)} className={`${line} mx-auto mt-6 block`}>{more.isPending ? "Loading…" : "Show older"}</button>}
    </div>
  );
}
function useAdd(channel: Channel, part: Part, done: () => void) {
  return useMutation({ mutationFn: (v: { body: string; options?: string[]; when?: string }) => sayInServer({ data: { channel: channel.id, photo: null, reply: null, ...v } }), onSuccess: () => { done(); part.tell(); }, onError: problem });
}

function Wall({ channel, server, userId }: View) {
  const part = useMessages(channel, userId);
  const [open, setOpen] = useState<string | null>(null);
  const photos = [...part.list].reverse(), shown = photos.find((m) => m.id === open);
  return (
    <>
      <div className="min-h-[55dvh] pb-6 pt-4">
        {part.newest.isPending && <div role="status" aria-label="Loading photos" className="wc-tg-wait h-64 rounded-3xl bg-card" />}
        {part.newest.isError && !photos.length && <p role="alert" className="mt-8 text-center text-sm text-muted-foreground">{part.newest.error.message}</p>}
        {part.newest.isSuccess && !photos.length && <div className="mt-12 text-center"><p className="font-display text-2xl font-extrabold">The wall is empty</p><p className="mt-2 text-muted-foreground">{server.joined ? "Post the first photo." : "Join and post the first photo."}</p></div>}
        <ul aria-label={`#${channel.name}`} className="columns-2 gap-2 sm:columns-3">{photos.map((m) => m.photo && (
          <li key={m.id} className="mb-2 break-inside-avoid">
            <button type="button" aria-label={`Open @${m.by.username}'s photo`} onClick={() => setOpen(m.id)} className="relative block w-full overflow-hidden rounded-2xl bg-card transition-transform active:scale-[0.98]">
              <img src={m.photo} alt={m.body || `Photo by @${m.by.username}`} loading="lazy" className="min-h-24 w-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-8 text-left text-xs font-bold text-white"><span className="min-w-0 flex-1 truncate">@{m.by.username}</span>{m.hearts > 0 && <span className="flex items-center gap-1"><Heart aria-hidden className="size-3" fill="currentColor" />{m.hearts}</span>}</span>
            </button>
          </li>
        ))}</ul>
        {part.hasMore && <button type="button" disabled={part.more.isPending} onClick={() => part.more.mutate(part.list[0]!.at)} className={`${line} mx-auto mt-6 block`}>{part.more.isPending ? "Loading…" : "Show older"}</button>}
      </div>
      {canPost(server) && <Writer channel={channel} userId={userId} reply={null} onReplyDone={() => {}} onSent={part.tell} />}
      <Dialog open={!!shown} onOpenChange={(on) => { if (!on) setOpen(null); }}>
        <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto rounded-3xl"><DialogTitle className="sr-only">Photo</DialogTitle>{shown && <ul><Message m={shown} joinedOn={false} canWrite={false} onReply={() => {}} onChanged={part.tell} onGone={() => { setOpen(null); part.drop(shown.id); }} /></ul>}</DialogContent>
      </Dialog>
    </>
  );
}

function Songs({ channel, server, userId }: View) {
  const part = useMessages(channel, userId);
  const [url, setUrl] = useState(""), [words, setWords] = useState("");
  const add = useAdd(channel, part, () => { setUrl(""); setWords(""); });
  const link = songIn(url.trim()).link;
  return (
    <Shell part={part} server={server} empty="Add the first song." add={
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (link) add.mutate({ body: `${words.trim()} ${url.trim()}`.trim() }); }}>
        <input aria-label="Song link" inputMode="url" maxLength={300} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a Spotify or SoundCloud link" className={field} />
        {url.trim() && !link && <p role="alert" className="text-sm text-muted-foreground">That isn't a Spotify or SoundCloud link.</p>}
        {link && <><input aria-label="Say something about it" maxLength={200} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Say something about it" className={field} /><button type="submit" disabled={add.isPending} className={`${solid} justify-self-start`}>{add.isPending ? "Adding…" : "Add song"}</button></>}
      </form>
    }>
      <ol aria-label={`#${channel.name}`} className="grid gap-6">{[...part.list].reverse().map((m) => { const song = songIn(m.body); return (
        <li key={m.id}>
          <p className="flex items-center gap-2"><ProfileAvatar src={m.by.avatar_url} name={m.by.name} className="size-7" />{names(m)}</p>
          {song.words && <p className="mt-2 break-words">{song.words}</p>}
          {song.link && <MusicLinkChip link={song.link} />}
          <MessageTools m={m} onChanged={part.tell} onGone={() => part.drop(m.id)} />
        </li>
      ); })}</ol>
    </Shell>
  );
}

export function PollCard({ m, color, canVote, onChanged, tools }: { m: ServerMessage; color: string; canVote: boolean; onChanged: () => void; tools?: ReactNode }) {
  const options = m.options ?? [], { total, voted, shares } = pollShares(options);
  const vote = useMutation({ mutationFn: (id: string) => serverRpc("wc104_vote", { p_option: id }), onSuccess: onChanged, onError: problem });
  const show = voted || !canVote;
  return (
    <div className="rounded-3xl border border-border bg-card p-5">
      <p className="break-words font-display text-xl font-extrabold leading-tight">{m.body}</p>
      <div className="mt-4 grid gap-2">{options.map((o, i) => (
        <button key={o.id} type="button" aria-pressed={o.mine} disabled={!canVote || vote.isPending} onClick={() => vote.mutate(o.id)} className={`relative flex min-h-12 items-center justify-between gap-3 overflow-hidden rounded-2xl border px-4 py-2 text-left font-bold ${o.mine ? "border-foreground" : "border-border"}`}>
          {show && <span aria-hidden className="absolute inset-y-0 left-0 transition-[width] duration-500" style={{ width: `${shares[i]}%`, background: color, opacity: o.mine ? 0.45 : 0.2 }} />}
          <span className="relative min-w-0 break-words">{o.label}</span>{show && <span className="relative shrink-0 tabular-nums">{shares[i]}%</span>}
        </button>
      ))}</div>
      <p className="mt-3 text-sm text-muted-foreground">{total} {total === 1 ? "vote" : "votes"}, asked by @{m.by.username}{canVote && !voted && ". Vote to see how it's going"}</p>
      {tools}
    </div>
  );
}
function Polls({ channel, server, userId }: View) {
  const part = useMessages(channel, userId);
  const [making, setMaking] = useState(false), [ask, setAsk] = useState(""), [answers, setAnswers] = useState(["", ""]);
  const add = useAdd(channel, part, () => { setMaking(false); setAsk(""); setAnswers(["", ""]); });
  const picks = answers.map((a) => a.trim()).filter(Boolean), ready = !!ask.trim() && picks.length > 1;
  return (
    <Shell part={part} server={server} empty="Ask the first one." add={making
      ? <form className="grid gap-2 rounded-3xl border border-border p-5" onSubmit={(e) => { e.preventDefault(); if (ready) add.mutate({ body: ask.trim(), options: picks }); }}>
        <input aria-label="Your question" maxLength={200} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Ask something" className={field} />
        {answers.map((a, i) => <input key={i} aria-label={`Answer ${i + 1}`} maxLength={60} value={a} onChange={(e) => setAnswers((all) => all.map((x, n) => (n === i ? e.target.value : x)))} placeholder={`Answer ${i + 1}`} className={field} />)}
        {answers.length < 4 && <button type="button" onClick={() => setAnswers((all) => [...all, ""])} className="min-h-11 justify-self-start text-sm font-bold underline">Another answer</button>}
        <div className="flex gap-2"><button type="submit" disabled={!ready || add.isPending} className={solid}>{add.isPending ? "Checking…" : "Post poll"}</button><button type="button" onClick={() => setMaking(false)} className={line}>Cancel</button></div>
      </form>
      : <button type="button" onClick={() => setMaking(true)} className={solid}>Make a poll</button>}>
      <ul aria-label={`#${channel.name}`} className="grid gap-4">{[...part.list].reverse().map((m) => <li key={m.id}><PollCard m={m} color={server.color} canVote={server.joined} onChanged={part.tell} tools={<MessageTools m={m} onChanged={part.tell} onGone={() => part.drop(m.id)} />} /></li>)}</ul>
    </Shell>
  );
}

function TopList({ channel, server, userId }: View) {
  const part = useMessages(channel, userId);
  const [text, setText] = useState("");
  const add = useAdd(channel, part, () => setText(""));
  return (
    <Shell part={part} server={server} empty="Put the first thing on the list." add={
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) add.mutate({ body: text.trim() }); }}>
        <input aria-label="Add to the list" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add to the list" className={field} />
        <button type="submit" disabled={!text.trim() || add.isPending} className={`${solid} shrink-0`}>{add.isPending ? "Adding…" : "Add"}</button>
      </form>
    }>
      <ol aria-label={`#${channel.name}`}>{byVotes(part.list).map((m, i) => (
        <li key={m.id} className="flex items-start gap-4 border-t border-border py-4 first:border-t-0">
          <span aria-hidden className="w-9 shrink-0 font-display text-3xl font-extrabold leading-none tabular-nums" style={i < 3 ? { color: server.color } : undefined}>{i + 1}</span>
          <div className="min-w-0 flex-1"><p className="break-words text-lg font-bold leading-snug">{m.body}</p>
            <MessageTools m={m} onChanged={part.tell} onGone={() => part.drop(m.id)} like={({ on, count, busy, tap }) => <button type="button" aria-pressed={on} aria-label={`Vote for ${m.body}`} disabled={busy} onClick={tap} className={`mr-2 flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm font-bold ${on ? "border-transparent text-black" : "border-border text-foreground"}`} style={on ? { background: server.color } : undefined}><ChevronUp aria-hidden className="size-4" />{count}</button>} />
          </div>
        </li>
      ))}</ol>
    </Shell>
  );
}

function DateBlock({ when, color }: { when: string; color: string }) {
  const d = new Date(when);
  return <span aria-hidden className="grid size-14 shrink-0 place-content-center rounded-2xl text-center text-black" style={{ background: color }}><span className="text-xs font-bold">{d.toLocaleDateString("en-US", { month: "short" })}</span><span className="font-display text-2xl font-extrabold leading-none">{d.getDate()}</span></span>;
}
const planTime = (when: string) => new Date(when).toLocaleString("en-US", { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function Plans({ channel, server, userId }: View) {
  const part = useMessages(channel, userId);
  const [making, setMaking] = useState(false), [what, setWhat] = useState(""), [at, setAt] = useState("");
  const add = useAdd(channel, part, () => { setMaking(false); setWhat(""); setAt(""); });
  return (
    <Shell part={part} server={server} empty="Plan the first one." add={making
      ? <form className="grid gap-3 rounded-3xl border border-border p-5" onSubmit={(e) => { e.preventDefault(); if (what.trim() && at) add.mutate({ body: what.trim(), when: new Date(at).toISOString() }); }}>
        <label className="grid gap-1.5 text-sm font-bold">What and where<input maxLength={200} value={what} onChange={(e) => setWhat(e.target.value)} className={field} /></label>
        <label className="grid gap-1.5 text-sm font-bold">When<input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={field} /></label>
        <p className="text-sm text-muted-foreground">Anybody on the app can see this, so pick a public place.</p>
        <div className="flex gap-2"><button type="submit" disabled={!what.trim() || !at || add.isPending} className={solid}>{add.isPending ? "Checking…" : "Post plan"}</button><button type="button" onClick={() => setMaking(false)} className={line}>Cancel</button></div>
      </form>
      : <button type="button" onClick={() => setMaking(true)} className={solid}>Make a plan</button>}>
      <ul aria-label={`#${channel.name}`} className="grid gap-4">{bySoonest(part.list).map((m) => (
        <li key={m.id} className="flex gap-4 rounded-3xl border border-border bg-card p-5">
          <DateBlock when={m.when!} color={server.color} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-lg font-bold leading-snug">{m.body}</p>
            <p className="mt-1 text-sm text-muted-foreground"><time dateTime={m.when!}>{planTime(m.when!)}</time>, by @{m.by.username}</p>
            <MessageTools m={m} onChanged={part.tell} onGone={() => part.drop(m.id)} like={({ on, count, busy, tap }) => <button type="button" aria-pressed={on} disabled={busy} onClick={tap} className={`mr-2 min-h-10 rounded-full border px-4 text-sm font-bold ${on ? "border-transparent text-black" : "border-border text-foreground"}`} style={on ? { background: server.color } : undefined}>{on ? "You're going" : "I'm going"}{count > 0 && ` (${count})`}</button>} />
          </div>
        </li>
      ))}</ul>
    </Shell>
  );
}

export function PartView(v: View) {
  const Kind = { talk: ChannelView, news: ChannelView, photos: Wall, songs: Songs, polls: Polls, list: TopList, plans: Plans }[v.channel.kind];
  return <Kind {...v} />;
}

/** What a tile shows from its part. Nothing here is a button, because the whole tile is one. */
function Peek({ kind, items, color }: { kind: PartKind; items: ServerMessage[]; color: string }) {
  const last = items[items.length - 1];
  if (!last) return <p className="text-sm opacity-70">Nothing here yet</p>;
  if (kind === "photos") {
    const photos = items.filter((m) => m.photo).reverse();
    return <span className="grid h-40 grid-cols-4 grid-rows-2 gap-1.5 overflow-hidden rounded-2xl sm:h-52">{photos.map((m, i) => <img key={m.id} src={m.photo!} alt={m.body || `Photo by @${m.by.username}`} loading="lazy" className={`size-full min-h-0 object-cover ${photos.length === 1 ? "col-span-4 row-span-2" : i === 0 || photos.length === 2 ? "col-span-2 row-span-2" : photos.length === 3 ? "col-span-2" : photos.length === 4 && i === 3 ? "col-span-2" : ""}`} />)}</span>;
  }
  if (kind === "list") return <span className="grid grid-cols-1 gap-1.5">{byVotes(items).map((m, i) => <span key={m.id} className="flex min-w-0 gap-2.5"><span className="font-display font-extrabold" style={{ color }}>{i + 1}</span><span className="min-w-0 truncate font-bold">{m.body}</span></span>)}</span>;
  if (kind === "polls") return <span className="block"><span className="line-clamp-3 font-bold leading-snug">{last.body}</span><span className="mt-2 flex flex-wrap gap-1.5">{(last.options ?? []).map((o) => <span key={o.id} className="max-w-full truncate rounded-full border border-border px-2.5 py-1 text-xs font-bold">{o.label}</span>)}</span></span>;
  if (kind === "plans") { const next = bySoonest(items)[0]!; return <span className="flex items-center gap-3"><DateBlock when={next.when!} color={color} /><span className="min-w-0"><span className="line-clamp-2 font-bold leading-snug">{next.body}</span>{next.hearts > 0 && <span className="text-sm text-muted-foreground">{next.hearts} going</span>}</span></span>; }
  if (kind === "news") return <span className="line-clamp-4 whitespace-pre-wrap break-words text-lg font-bold leading-snug">{last.body || "A new photo"}</span>;
  return <span className="grid gap-2.5">{items.slice(-2).map((m) => { const { words, link } = songIn(m.body); return <span key={m.id} className="flex items-start gap-2"><ProfileAvatar src={m.by.avatar_url} name={m.by.name} className="size-6" /><span className="line-clamp-2 min-w-0 break-words text-sm">{words || (link ? `A song on ${link.provider === "spotify" ? "Spotify" : "SoundCloud"}` : "A photo")}</span></span>; })}</span>;
}

/** The front of a server: a tile for every part, showing what's going on in it. */
export function ServerHome({ server, userId, onOpen, onAdd }: { server: Server; userId: string; onOpen: (id: string) => void; onAdd: () => void }) {
  const home = useQuery({ queryKey: ["server-messages", userId, "home", server.id], queryFn: () => readServerHome({ data: { server: server.id } }), refetchInterval: 45_000, retry: 1 });
  if (home.isPending) return <div role="status" aria-label="Loading what's new" className="wc-tg-wait mt-4 h-64 rounded-3xl bg-card" />;
  const wide = (k: PartKind) => k === "photos" || k === "news";
  return (
    <ul aria-label="Parts" className="grid grid-flow-row-dense grid-cols-2 gap-3 pb-24 pt-4">
      {server.channels.map((c) => { const Icon = PART_ICON[c.kind], news = c.kind === "news"; return (
        <li key={c.id} className={wide(c.kind) ? "col-span-2" : ""}>
          <button type="button" onClick={() => onOpen(c.id)} className={`flex size-full flex-col gap-4 rounded-3xl p-4 text-left transition-transform active:scale-[0.98] sm:p-5 ${news ? "text-black" : "min-h-44 bg-card"}`} style={news ? { background: server.color } : undefined}>
            <span className="flex w-full items-center gap-2"><Icon aria-hidden className="size-5 shrink-0" style={news ? undefined : { color: server.color }} /><span className="min-w-0 truncate font-display text-lg font-extrabold leading-tight">{c.name.replaceAll("-", " ")}</span></span>
            <span className="block w-full min-w-0">{home.isError ? <span className="text-sm text-muted-foreground">Tap to open</span> : <Peek kind={c.kind} items={home.data[c.id] ?? []} color={server.color} />}</span>
          </button>
        </li>
      ); })}
      {server.can_add && <li><button type="button" onClick={onAdd} className="grid size-full min-h-44 place-content-center justify-items-center gap-2 rounded-3xl border-2 border-dashed border-border p-4 font-bold transition-[border-color,transform] hover:border-foreground active:scale-[0.98]"><Plus aria-hidden className="size-6" />Add a part</button></li>}
    </ul>
  );
}

/** Pick a kind, name it, done. */
export function AddPart({ server, onDone, onClose }: { server: Server; onDone: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<PartKind | null>(null), [name, setName] = useState("");
  const clean = channelName(name), kinds = PARTS.filter((p) => p.kind !== "news" || server.rank >= 3);
  const add = useMutation({ mutationFn: () => addServerChannel({ data: { server: server.id, name: clean, kind: kind! } }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["server-messages"] }); onDone(); }, onError: problem });
  // Starts with a name that isn't taken, so one tap is enough.
  const pick = (k: PartKind, start: string) => { setKind(k); if (!name.trim() || PARTS.some((p) => name.replace(/-\d+$/, "") === p.start)) { let n = 1, free = start; while (server.channels.some((c) => c.name === free)) free = `${start}-${++n}`; setName(free); } };
  return (
    <section aria-label="Add a part" className="mt-4 rounded-3xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl font-extrabold">Add a part</h2><button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full"><X aria-hidden className="size-5" /></button></div>
      <div role="group" aria-label="What kind" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{kinds.map((p) => { const Icon = PART_ICON[p.kind], on = kind === p.kind; return (
        <button key={p.kind} type="button" aria-pressed={on} onClick={() => pick(p.kind, p.start)} className={`rounded-2xl border p-4 text-left transition-transform active:scale-[0.98] ${on ? "border-transparent text-black" : "border-border"}`} style={on ? { background: server.color } : undefined}><Icon aria-hidden className="size-5" /><strong className="mt-3 block leading-tight">{p.name}</strong><span className={`mt-1 block text-sm leading-snug ${on ? "" : "text-muted-foreground"}`}>{p.about}</span></button>
      ); })}</div>
      {kind && <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (clean.length > 1) add.mutate(); }}>
        <input aria-label="Name it" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} className={field} />
        <button type="submit" disabled={clean.length < 2 || add.isPending} className={`${solid} shrink-0`}>{add.isPending ? "Adding…" : "Add it"}</button>
      </form>}
      {server.rank < 3 && <p className="mt-3 text-sm text-muted-foreground">You can have 2 up at once. Everybody in the server can use them.</p>}
    </section>
  );
}
