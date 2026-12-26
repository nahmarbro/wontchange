import { useUnblockedFor } from "@/lib/blocks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowUp, ChevronLeft, Heart, ImagePlus, MoreHorizontal, Settings, Users, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { OwnerName } from "@/components/OwnerName";
import { ProfileAvatar } from "@/components/ProfileBits";
import { line, problem, ServerForm, serverRpc, solid } from "@/components/Servers";
import { shrink, upload } from "@/components/useTogether";
import { supabase } from "@/integrations/supabase/client";
import { ago } from "@/lib/ago";
import { carriesOn, channelName, joinPages, songIn, type Channel, type Server, type ServerAct, type ServerMember, type ServerMessage } from "@/lib/servers";
import { addServerChannel, readServer, removeServerMessage, sayInServer } from "@/lib/servers.functions";

const PAGE = 50, SAY = "say", GAP = 1500;
const small = "min-h-10 rounded-full px-3 text-sm font-bold";

/** Messages for one channel. A tiny "something's new" signal goes to everybody looking at it, and each phone then asks for the newest once. */
function useMessages(channel: Channel, userId: string) {
  const qc = useQueryClient();
  const key = ["server-messages", userId, channel.id];
  const newest = useQuery({ queryKey: key, queryFn: () => readServer({ data: { channel: channel.id } }), refetchInterval: 25_000, retry: 1 });
  const [older, setOlder] = useState<ServerMessage[]>([]);
  const [done, setDone] = useState(false);
  const tell = useRef<() => void>(() => {});
  const again = useRef(() => {});
  again.current = () => void qc.invalidateQueries({ queryKey: key });
  useEffect(() => {
    if (typeof supabase.channel !== "function") return;
    let joined = false, last = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const room = supabase.channel(`server-${channel.id}`);
    // However many signals come in, look at most once every second and a half, and not while the app is in the background.
    const look = () => { if (timer || document.hidden) return; timer = setTimeout(() => { timer = undefined; last = Date.now(); again.current(); }, Math.max(50, last + GAP - Date.now())); };
    room.on("broadcast", { event: SAY }, look).subscribe((status) => { joined = status === "SUBSCRIBED"; });
    tell.current = () => { again.current(); if (joined) void room.send({ type: "broadcast", event: SAY, payload: {} }); };
    return () => { clearTimeout(timer); void supabase.removeChannel(room); };
  }, [channel.id]);
  const more = useMutation({
    mutationFn: (before: string) => readServer({ data: { channel: channel.id, before } }),
    onSuccess: (page) => { setOlder((all) => joinPages(page, all)); if (page.length < PAGE) setDone(true); }, onError: problem,
  });
  // What slid off the newest page stays on screen.
  const before = useRef<ServerMessage[]>([]);
  useEffect(() => {
    const now = newest.data;
    if (!now) return;
    const first = now[0];
    if (first && now.length === PAGE) { const slid = before.current.filter((m) => m.at < first.at); if (slid.length) setOlder((all) => joinPages(all, slid)); }
    before.current = now;
  }, [newest.data]);
  const { keep } = useUnblockedFor(userId);
  const all = joinPages(older, newest.data ?? []), list = keep(all, (m) => m.by.id);
  return { list, newest, more, hasMore: !done && all.length >= PAGE, tell: () => tell.current(), drop: (id: string) => setOlder((all) => all.filter((m) => m.id !== id)) };
}

function Message({ m, joinedOn, canWrite, onReply, onChanged, onGone }: { m: ServerMessage; joinedOn: boolean; canWrite: boolean; onReply: () => void; onChanged: () => void; onGone: () => void }) {
  const [open, setOpen] = useState(false), [reporting, setReporting] = useState(false);
  const [love, setLove] = useState<boolean | null>(null);
  const loved = love ?? m.loved, hearts = m.hearts + (love === null || love === m.loved ? 0 : love ? 1 : -1);
  useEffect(() => setLove(null), [m.loved, m.hearts]);
  const heart = useMutation({ mutationFn: (on: boolean) => serverRpc("wc91_heart", { p_message: m.id, p_on: on }), onMutate: setLove, onSuccess: onChanged, onError: (e) => { setLove(null); problem(e); } });
  const remove = useMutation({ mutationFn: () => removeServerMessage({ data: { id: m.id } }), onSuccess: () => { onGone(); onChanged(); }, onError: problem });
  const report = useMutation({ mutationFn: (reason: string) => serverRpc("wc91_report", { p_message: m.id, p_reason: reason }), onSuccess: () => { toast.success("Thanks. Moderators have been told."); setOpen(false); setReporting(false); }, onError: problem });
  const { link, words } = songIn(m.body);
  return (
    <li className={`flex gap-3 ${joinedOn ? "mt-1" : "mt-5"}`}>
      <span className="w-10 shrink-0">{!joinedOn && <Link to="/u/$username" params={{ username: m.by.username }} aria-label={`@${m.by.username}`}><ProfileAvatar src={m.by.avatar_url} name={m.by.name} className="size-10" /></Link>}</span>
      <div className="min-w-0 flex-1">
        {!joinedOn && <p className="flex items-baseline gap-2"><Link to="/u/$username" params={{ username: m.by.username }} className="truncate font-bold"><OwnerName userId={m.by.id}>{m.by.name}</OwnerName></Link><time dateTime={m.at} className="shrink-0 text-xs text-muted-foreground">{ago(m.at)}</time></p>}
        {m.reply && <p className="mt-1 truncate border-l-2 border-border pl-2 text-sm text-muted-foreground">@{m.reply.username}: {m.reply.photo_only ? "a photo" : m.reply.body || "a message that's gone"}</p>}
        {words && <p className="whitespace-pre-wrap break-words text-base leading-relaxed">{words}</p>}
        {link && <div className="mt-2 max-w-md"><MusicLinkChip link={link} /></div>}
        {m.photo && <a href={m.photo} target="_blank" rel="noreferrer" className="mt-2 block w-fit"><img src={m.photo} alt={words || `Photo by @${m.by.username}`} loading="lazy" className="max-h-[26rem] max-w-full rounded-2xl" /></a>}
        <div className="-ml-2 flex items-center text-muted-foreground">
          <button type="button" aria-pressed={loved} aria-label={`Heart @${m.by.username}'s message`} disabled={heart.isPending} onClick={() => heart.mutate(!loved)} className={`flex ${small} items-center gap-1.5`}><Heart aria-hidden className={`size-4 ${loved ? "text-[#ff3b5c]" : ""}`} fill={loved ? "currentColor" : "none"} />{hearts > 0 && hearts}</button>
          {canWrite && <button type="button" onClick={onReply} className={small}>Reply</button>}
          <button type="button" aria-label={`More for @${m.by.username}'s message`} aria-expanded={open} onClick={() => { setOpen((v) => !v); setReporting(false); }} className={small}><MoreHorizontal aria-hidden className="size-4" /></button>
          {open && !reporting && <>
            {m.can_remove && <button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={`${small} text-foreground`}>Remove</button>}
            {!m.mine && <button type="button" onClick={() => setReporting(true)} className={`${small} text-foreground`}>Report</button>}
          </>}
        </div>
        {open && reporting && <p className="flex flex-wrap items-center gap-1 text-sm">What's wrong?{["Mean or bullying", "Nudity or sexual", "Someone looks under 18", "Spam", "Something else"].map((r) => <button key={r} type="button" disabled={report.isPending} onClick={() => report.mutate(r)} className={`${small} border border-border`}>{r}</button>)}</p>}
      </div>
    </li>
  );
}

function Writer({ channel, userId, reply, onReplyDone, onSent }: { channel: Channel; userId: string; reply: ServerMessage | null; onReplyDone: () => void; onSent: () => void }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => { if (!file) { setPreview(null); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  const send = useMutation({
    mutationFn: async () => sayInServer({ data: { channel: channel.id, body: text.trim(), photo: file ? await upload(userId, await shrink(file)) : null, reply: reply?.id ?? null } }),
    onSuccess: () => { setText(""); setFile(null); onReplyDone(); onSent(); }, onError: problem,
  });
  const ready = channel.kind === "photos" ? !!file : !!(text.trim() || file);
  return (
    <form className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3" onSubmit={(e) => { e.preventDefault(); if (ready && !send.isPending) send.mutate(); }}>
      {reply && <p className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><span className="min-w-0 flex-1 truncate">Replying to @{reply.by.username}</span><button type="button" aria-label="Stop replying" onClick={onReplyDone} className="grid size-9 place-items-center"><X aria-hidden className="size-4" /></button></p>}
      {preview && <p className="mb-2 flex items-end gap-2"><img src={preview} alt="Your photo" className="h-24 rounded-xl" /><button type="button" onClick={() => setFile(null)} className={small}>Take off</button></p>}
      <div className="flex items-end gap-2">
        <label className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-full border border-border focus-within:border-foreground"><ImagePlus aria-hidden className="size-5" /><input type="file" accept="image/*" aria-label="Add a photo" className="sr-only" disabled={send.isPending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setFile(f); }} /></label>
        <textarea aria-label={`Message #${channel.name}`} rows={1} maxLength={1000} value={text} placeholder={channel.kind === "photos" ? "Add a photo, and say something about it" : `Message #${channel.name}`}
          onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`; }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.("(pointer: fine)").matches) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          className="min-h-12 min-w-0 flex-1 resize-none rounded-3xl border border-border bg-card px-4 py-3 text-base leading-snug focus-visible:border-foreground focus-visible:outline-hidden" />
        <button type="submit" aria-label="Send" disabled={!ready || send.isPending} className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"><ArrowUp aria-hidden className="size-5" /></button>
      </div>
      {send.isPending && <p role="status" className="mt-1 text-xs text-muted-foreground">{file ? "Checking your photo…" : "Sending…"}</p>}
    </form>
  );
}

export function ChannelView({ channel, server, userId }: { channel: Channel; server: Server; userId: string }) {
  const { list, newest, more, hasMore, tell, drop } = useMessages(channel, userId);
  const [reply, setReply] = useState<ServerMessage | null>(null);
  const end = useRef<HTMLDivElement>(null), near = useRef(true), lastId = list[list.length - 1]?.id;
  useEffect(() => {
    const look = () => { near.current = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 320; };
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);
  // Follows the talk, unless you've scrolled up to read.
  useLayoutEffect(() => { if (lastId && near.current) end.current?.scrollIntoView?.({ block: "end" }); }, [lastId]);
  const muted = !!server.muted_until;
  return (
    <div className="flex min-h-[55dvh] flex-col">
      <div className="flex-1 pb-4">
        {hasMore && <button type="button" disabled={more.isPending} onClick={() => { near.current = false; more.mutate(list[0]!.at); }} className={`${line} mx-auto mt-4 block`}>{more.isPending ? "Loading…" : "Older messages"}</button>}
        {newest.isPending && <div role="status" aria-label="Loading messages" className="wc-tg-wait mt-5 h-40 rounded-3xl bg-card" />}
        {newest.isError && !list.length && <p role="alert" className="mt-8 text-center text-sm text-muted-foreground">{newest.error.message}</p>}
        {newest.isSuccess && !list.length && <div className="mt-10 text-center"><p className="font-display text-2xl font-extrabold">It's quiet in here</p><p className="mt-2 text-muted-foreground">{server.joined ? channel.kind === "photos" ? "Post the first photo." : "Say the first thing." : "Join and say the first thing."}</p></div>}
        <ul aria-label={`#${channel.name}`}>{list.map((m, i) => <Message key={m.id} m={m} joinedOn={carriesOn(list[i - 1], m)} canWrite={server.joined && !muted} onReply={() => setReply(m)} onChanged={tell} onGone={() => drop(m.id)} />)}</ul>
        <div ref={end} className="scroll-mb-28" />
      </div>
      {server.joined && (muted ? <p role="status" className="border-t border-border py-4 text-center text-sm text-muted-foreground">You're muted here until {new Date(server.muted_until!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
        : <Writer key={channel.id} channel={channel} userId={userId} reply={reply} onReplyDone={() => setReply(null)} onSent={() => { near.current = true; tell(); }} />)}
    </div>
  );
}

const ROLE = { head: "Runs it", mod: "Mod", member: "" } as const;
export function MemberRow({ p, server, userId, onAct, busy }: { p: ServerMember; server: Server; userId: string; onAct: (user: string, act: ServerAct) => void; busy: boolean }) {
  const [open, setOpen] = useState(false), [sure, setSure] = useState<"kick" | "ban" | null>(null);
  const can = p.id !== userId && server.rank >= 2 && server.rank > p.rank;
  const go = (act: ServerAct) => { onAct(p.id, act); setOpen(false); setSure(null); };
  return (
    <li className="py-2">
      <div className="flex items-center gap-3">
        <Link to="/u/$username" params={{ username: p.username }} className="flex min-w-0 flex-1 items-center gap-3"><ProfileAvatar src={p.avatar_url} name={p.name} className="size-10" /><span className="min-w-0"><span className="block truncate font-bold">{p.name}</span><span className="block truncate text-sm text-muted-foreground">@{p.username}{ROLE[p.role] && `, ${ROLE[p.role].toLowerCase()}`}{p.muted && ", muted"}</span></span></Link>
        {can && <button type="button" aria-label={`Manage @${p.username}`} aria-expanded={open} onClick={() => { setOpen((v) => !v); setSure(null); }} className="grid size-11 place-items-center rounded-full"><MoreHorizontal aria-hidden className="size-5" /></button>}
      </div>
      {open && can && <div className="mt-2 flex flex-wrap gap-2">
        {sure ? <>
          <p className="w-full text-sm">{sure === "ban" ? `Ban @${p.username}? They can't come back, and what they said today goes away.` : `Kick @${p.username}? They can join again.`}{p.role === "head" && " You'll run this server instead of them."}</p>
          <button type="button" disabled={busy} onClick={() => go(sure)} className={`${small} bg-[#c8102e] text-white`}>{sure === "ban" ? "Ban" : "Kick"}</button><button type="button" onClick={() => setSure(null)} className={`${small} border border-border`}>Cancel</button>
        </> : <>
          <button type="button" disabled={busy} onClick={() => go(p.muted ? "unmute" : "mute")} className={`${small} border border-border`}>{p.muted ? "Unmute" : "Mute for an hour"}</button>
          {server.rank >= 3 && p.role !== "head" && <button type="button" disabled={busy} onClick={() => go(p.role === "mod" ? "unmod" : "mod")} className={`${small} border border-border`}>{p.role === "mod" ? "Take mod away" : "Make mod"}</button>}
          <button type="button" onClick={() => setSure("kick")} className={`${small} border border-border`}>Kick</button>
          <button type="button" onClick={() => setSure("ban")} className={`${small} border border-border`}>Ban</button>
        </>}
      </div>}
    </li>
  );
}

function Manage({ server, onChanged }: { server: Server; onChanged: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState(""), [kind, setKind] = useState<"talk" | "photos">("talk"), [closing, setClosing] = useState(false);
  const clean = channelName(name);
  const add = useMutation({ mutationFn: () => addServerChannel({ data: { server: server.id, name: clean, kind } }), onSuccess: () => { setName(""); onChanged(); }, onError: problem });
  const close = useMutation({ mutationFn: () => serverRpc("wc91_close", { p_server: server.id }), onSuccess: () => { toast.success("Server closed."); onChanged(); void navigate({ to: "/servers" }); }, onError: problem });
  return (
    <div className="grid gap-8">
      <ServerForm staff start={server} onDone={onChanged} />
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (clean.length > 1) add.mutate(); }}>
        <h3 className="font-display text-lg font-extrabold">Add a channel</h3>
        <input aria-label="Channel name" maxLength={24} value={name} placeholder="Name" onChange={(e) => setName(e.target.value)} className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-base" />
        <div role="group" aria-label="What it's for" className="flex gap-2">{(["talk", "photos"] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={kind === k ? solid : line}>{k === "talk" ? "Talking" : "Photos"}</button>)}</div>
        <button type="submit" disabled={clean.length < 2 || add.isPending} className={`${line} justify-self-start`}>{clean.length > 1 ? `Add #${clean}` : "Add"}</button>
      </form>
      {server.rank >= 4 && <div>{closing ? <div className="flex flex-wrap items-center gap-2"><p className="w-full text-sm">Close {server.name} for everybody? What people said is kept, but nobody can see it.</p><button type="button" disabled={close.isPending} onClick={() => close.mutate()} className={`${small} bg-[#c8102e] text-white`}>Close it</button><button type="button" onClick={() => setClosing(false)} className={`${small} border border-border`}>Cancel</button></div> : <button type="button" onClick={() => setClosing(true)} className="min-h-11 text-sm text-muted-foreground underline">Close this server</button>}</div>}
    </div>
  );
}

export function ServerRoom({ slug, userId }: { slug: string; userId: string }) {
  const qc = useQueryClient();
  const room = useQuery({ queryKey: ["server", userId, slug], queryFn: () => serverRpc<Server | null>("wc91_open", { p_slug: slug }), staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  const [at, setAt] = useState<string | null>(null);
  const [panel, setPanel] = useState<"people" | "manage" | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["server", userId, slug] }); void qc.invalidateQueries({ queryKey: ["servers"] }); };
  const join = useMutation({ mutationFn: (on: boolean) => serverRpc("wc91_join", { p_server: room.data!.id, p_on: on }), onSuccess: refresh, onError: problem });
  const act = useMutation({ mutationFn: (v: { user: string; act: ServerAct }) => serverRpc("wc91_act", { p_server: room.data!.id, p_user: v.user, p_act: v.act }), onSuccess: () => { refresh(); void qc.invalidateQueries({ queryKey: ["server-messages"] }); }, onError: problem });
  const s = room.data;
  if (room.isPending) return <main className="mx-auto max-w-3xl px-4 py-8"><div role="status" aria-label="Loading server" className="wc-tg-wait h-56 rounded-3xl bg-card" /></main>;
  if (!s) return <main className="mx-auto max-w-xl px-5 py-20 text-center"><h1 className="font-display text-3xl font-extrabold">{room.isError ? "This server didn't load" : "This server isn't here"}</h1><Link to="/servers" className="mt-6 inline-block underline">See all servers</Link></main>;
  const channel = s.channels.find((c) => c.id === at) ?? s.channels[0];
  return (
    <main className="mx-auto max-w-3xl px-4 pt-4">
      <Link to="/servers" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold"><ChevronLeft aria-hidden className="size-4" />Servers</Link>
      <header className="mt-1 rounded-3xl p-6 text-black" style={{ background: s.color }}>
        <h1 className="break-words font-display text-4xl font-extrabold leading-none sm:text-5xl">{s.name}</h1>
        {s.about && <p className="mt-3 max-w-lg text-base font-medium">{s.about}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          {!s.joined && <button type="button" disabled={join.isPending} onClick={() => join.mutate(true)} className="min-h-11 rounded-full bg-black px-6 text-sm font-bold text-white transition-transform active:scale-95">Join</button>}
          <button type="button" aria-pressed={panel === "people"} onClick={() => setPanel(panel === "people" ? null : "people")} className="flex min-h-11 items-center gap-2 rounded-full border-2 border-black px-4 text-sm font-bold"><Users aria-hidden className="size-4" />{s.members}<span className="sr-only"> members</span></button>
          {s.rank >= 3 && <button type="button" aria-label="Server settings" aria-pressed={panel === "manage"} onClick={() => setPanel(panel === "manage" ? null : "manage")} className="grid size-11 place-items-center rounded-full border-2 border-black"><Settings aria-hidden className="size-4" /></button>}
        </div>
      </header>
      {panel === "people" && <section aria-label="Members" className="mt-4 rounded-3xl border border-border bg-card p-5">
        {s.rules && <><h2 className="font-display text-lg font-extrabold">Rules</h2><p className="mb-5 mt-1 whitespace-pre-wrap break-words text-muted-foreground">{s.rules}</p></>}
        <h2 className="font-display text-lg font-extrabold">Members</h2>
        <ul className="mt-1">{s.people.map((p) => <MemberRow key={p.id} p={p} server={s} userId={userId} busy={act.isPending} onAct={(user, what) => act.mutate({ user, act: what })} />)}</ul>
        {!!s.banned?.length && <><h2 className="mt-5 font-display text-lg font-extrabold">Banned</h2><ul>{s.banned.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">@{p.username}</span><button type="button" aria-label={`Unban @${p.username}`} disabled={act.isPending} onClick={() => act.mutate({ user: p.id, act: "unban" })} className={`${small} border border-border`}>Unban</button></li>)}</ul></>}
        {s.joined && <button type="button" disabled={join.isPending} onClick={() => join.mutate(false)} className="mt-4 min-h-11 text-sm text-muted-foreground underline">Leave this server</button>}
      </section>}
      {panel === "manage" && s.rank >= 3 && <section aria-label="Server settings" className="mt-4 rounded-3xl border border-border bg-card p-5"><Manage key={s.id} server={s} onChanged={refresh} /></section>}
      <nav aria-label="Channels" className="wc-feed-row sticky top-0 z-10 -mx-4 mt-4 flex gap-2 overflow-x-auto bg-background px-4 py-2">{s.channels.map((c) => <button key={c.id} type="button" aria-current={c.id === channel?.id ? "page" : undefined} onClick={() => setAt(c.id)} className={`min-h-11 shrink-0 rounded-full px-5 text-sm font-bold ${c.id === channel?.id ? "bg-foreground text-background" : "border border-border"}`}>#{c.name}</button>)}</nav>
      {channel && <ChannelView key={channel.id} channel={channel} server={s} userId={userId} />}
    </main>
  );
}
