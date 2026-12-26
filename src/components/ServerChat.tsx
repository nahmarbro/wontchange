import { useUnblockedFor } from "@/lib/blocks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUp, Heart, ImagePlus, MoreHorizontal, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { OwnerName } from "@/components/OwnerName";
import { ProfileAvatar } from "@/components/ProfileBits";
import { line, problem, serverRpc } from "@/components/Servers";
import { shrink, upload } from "@/components/useTogether";
import { supabase } from "@/integrations/supabase/client";
import { ago } from "@/lib/ago";
import { carriesOn, joinPages, ownOrder, songIn, type Channel, type Server, type ServerMessage } from "@/lib/servers";
import { readServer, removeServerMessage, sayInServer } from "@/lib/servers.functions";

const PAGE = 50, SAY = "say", GAP = 1500;
export const small = "min-h-10 rounded-full px-3 text-sm font-bold";

/** Messages for one channel. A tiny "something's new" signal goes to everybody looking at it, and each phone then asks for the newest once. */
export function useMessages(channel: Channel, userId: string) {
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
    if (first && now.length === PAGE && !ownOrder(channel.kind)) { const slid = before.current.filter((m) => m.at < first.at); if (slid.length) setOlder((all) => joinPages(all, slid)); }
    before.current = now;
  }, [newest.data, channel.kind]);
  const { keep } = useUnblockedFor(userId);
  const all = joinPages(older, newest.data ?? []), list = keep(all, (m) => m.by.id);
  return { list, newest, more, hasMore: !done && !ownOrder(channel.kind) && all.length >= PAGE, tell: () => tell.current(), drop: (id: string) => setOlder((all) => all.filter((m) => m.id !== id)) };
}

type Row = { m: ServerMessage; onChanged: () => void; onGone: () => void };
/** Heart, reply, remove and report, for anything in any part. `like` draws the heart some other way, for votes and who's going. */
export function MessageTools({ m, onChanged, onGone, onReply, like }: Row & { onReply?: () => void; like?: (p: { on: boolean; count: number; busy: boolean; tap: () => void }) => ReactNode }) {
  const [open, setOpen] = useState(false), [reporting, setReporting] = useState(false);
  const [love, setLove] = useState<boolean | null>(null);
  const loved = love ?? m.loved, hearts = m.hearts + (love === null || love === m.loved ? 0 : love ? 1 : -1);
  useEffect(() => setLove(null), [m.loved, m.hearts]);
  const heart = useMutation({ mutationFn: (on: boolean) => serverRpc("wc91_heart", { p_message: m.id, p_on: on }), onMutate: setLove, onSuccess: onChanged, onError: (e) => { setLove(null); problem(e); } });
  const remove = useMutation({ mutationFn: () => removeServerMessage({ data: { id: m.id } }), onSuccess: () => { onGone(); onChanged(); }, onError: problem });
  const report = useMutation({ mutationFn: (reason: string) => serverRpc("wc91_report", { p_message: m.id, p_reason: reason }), onSuccess: () => { toast.success("Thanks. Moderators have been told."); setOpen(false); setReporting(false); }, onError: problem });
  const tap = () => heart.mutate(!loved);
  return (
    <>
      <div className={`flex flex-wrap items-center text-muted-foreground ${like ? "mt-2" : ""}`}>
        {like ? like({ on: loved, count: hearts, busy: heart.isPending, tap }) : <button type="button" aria-pressed={loved} aria-label={`Heart @${m.by.username}'s message`} disabled={heart.isPending} onClick={tap} className={`-ml-2 flex ${small} items-center gap-1.5`}><Heart aria-hidden className={`size-4 ${loved ? "text-[#ff3b5c]" : ""}`} fill={loved ? "currentColor" : "none"} />{hearts > 0 && hearts}</button>}
        {onReply && <button type="button" onClick={onReply} className={small}>Reply</button>}
        <button type="button" aria-label={`More for @${m.by.username}'s message`} aria-expanded={open} onClick={() => { setOpen((v) => !v); setReporting(false); }} className={small}><MoreHorizontal aria-hidden className="size-4" /></button>
        {open && !reporting && <>
          {m.can_remove && <button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={`${small} text-foreground`}>Remove</button>}
          {!m.mine && <button type="button" onClick={() => setReporting(true)} className={`${small} text-foreground`}>Report</button>}
        </>}
      </div>
      {open && reporting && <p className="flex flex-wrap items-center gap-1 text-sm">What's wrong?{["Mean or bullying", "Nudity or sexual", "Someone looks under 18", "Spam", "Something else"].map((r) => <button key={r} type="button" disabled={report.isPending} onClick={() => report.mutate(r)} className={`${small} border border-border`}>{r}</button>)}</p>}
    </>
  );
}

export function Message({ m, joinedOn, canWrite, onReply, onChanged, onGone }: Row & { joinedOn: boolean; canWrite: boolean; onReply: () => void }) {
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
        <MessageTools m={m} onChanged={onChanged} onGone={onGone} onReply={canWrite ? onReply : undefined} />
      </div>
    </li>
  );
}

export function Writer({ channel, userId, reply, onReplyDone, onSent }: { channel: Channel; userId: string; reply: ServerMessage | null; onReplyDone: () => void; onSent: () => void }) {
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
        <textarea aria-label={`Message #${channel.name}`} rows={1} maxLength={1000} value={text} placeholder={channel.kind === "photos" ? "Add a photo" : `Message #${channel.name}`}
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
  const muted = !!server.muted_until, writes = channel.kind !== "news" || server.rank >= 2;
  return (
    <div className="flex min-h-[55dvh] flex-col">
      <div className="flex-1 pb-4">
        {hasMore && <button type="button" disabled={more.isPending} onClick={() => { near.current = false; more.mutate(list[0]!.at); }} className={`${line} mx-auto mt-4 block`}>{more.isPending ? "Loading…" : "Older messages"}</button>}
        {newest.isPending && <div role="status" aria-label="Loading messages" className="wc-tg-wait mt-5 h-40 rounded-3xl bg-card" />}
        {newest.isError && !list.length && <p role="alert" className="mt-8 text-center text-sm text-muted-foreground">{newest.error.message}</p>}
        {newest.isSuccess && !list.length && <div className="mt-10 text-center"><p className="font-display text-2xl font-extrabold">It's quiet in here</p><p className="mt-2 text-muted-foreground">{!writes ? "News from the mods shows up here." : server.joined ? "Say the first thing." : "Join and say the first thing."}</p></div>}
        <ul aria-label={`#${channel.name}`}>{list.map((m, i) => <Message key={m.id} m={m} joinedOn={carriesOn(list[i - 1], m)} canWrite={server.joined && !muted && writes} onReply={() => setReply(m)} onChanged={tell} onGone={() => drop(m.id)} />)}</ul>
        <div ref={end} className="scroll-mb-28" />
      </div>
      {server.joined && writes && (muted ? <p role="status" className="border-t border-border py-4 text-center text-sm text-muted-foreground">You're muted here until {new Date(server.muted_until!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
        : <Writer key={channel.id} channel={channel} userId={userId} reply={reply} onReplyDone={() => setReply(null)} onSent={() => { near.current = true; tell(); }} />)}
    </div>
  );
}
