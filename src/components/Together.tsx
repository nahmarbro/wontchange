import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { EyeOff, Film, Hourglass, Lock, Mail as MailIcon, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { smallButton } from "@/components/ProfileMinds";
import { liveAvatar } from "@/components/useLiveRoom";
import { problem, shrink, upload, useActs, useTogether } from "@/components/useTogether";
import type { Blind, Chain, Person, Tab } from "@/lib/together";

const card = "grid gap-3 rounded-xl border border-border bg-card p-4";
const field = "w-full rounded-md border border-border bg-background p-3 text-base";
const quiet = "text-xs text-muted-foreground underline disabled:opacity-40";
const day = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });

export function By({ person, note }: { person: Person; note?: string }) {
  return <Link to="/u/$username" params={{ username: person.username }} className="flex min-w-0 items-center gap-2 text-sm"><ProfileAvatar src={liveAvatar(person.avatar_url)} name={person.username} className="size-8 text-xs" /><span className="min-w-0 truncate"><strong>@{person.username}</strong>{note && <span className="text-muted-foreground"> {note}</span>}</span></Link>;
}

/** Take it down if it's yours, report it if it isn't. */
export function Tidy({ kind, id, canRemove, mine = false }: { kind: "guestbook" | "letter" | "capsule" | "blind" | "link"; id: string; canRemove: boolean; mine?: boolean }) {
  const { act } = useActs();
  const [ask, setAsk] = useState<"remove" | "report" | null>(null);
  if (ask === "remove") return <p className="flex flex-wrap gap-3 text-xs">Delete this for good?<button type="button" disabled={act.isPending} className={quiet} onClick={() => act.mutate({ act: "remove", kind, id })}>Delete</button><button type="button" className={quiet} onClick={() => setAsk(null)}>Keep it</button></p>;
  if (ask === "report") return <p className="flex flex-wrap gap-3 text-xs">What's wrong?{["Mean or bullying", "Nudity or sexual", "Someone looks under 18", "Something else"].map((r) => <button key={r} type="button" disabled={act.isPending} className={quiet} onClick={() => { act.mutate({ act: "report", kind, id, reason: r }); setAsk(null); }}>{r}</button>)}<button type="button" className={quiet} onClick={() => setAsk(null)}>Cancel</button></p>;
  return <p className="flex gap-4">{canRemove && <button type="button" className={quiet} onClick={() => setAsk("remove")}>Delete</button>}{!mine && <button type="button" className={quiet} onClick={() => setAsk("report")}>Report</button>}</p>;
}

function usePhoto() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => { if (!file) { setPreview(null); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  return { file, preview, setFile };
}
type Photo = ReturnType<typeof usePhoto>;
const pill = "inline-flex min-h-11 items-center rounded-full border border-current px-4 text-xs font-bold disabled:opacity-40";
const ink = "inline-flex min-h-12 w-fit items-center justify-center rounded-full bg-black px-6 text-xs font-bold tracking-wider text-white disabled:opacity-40";
const paper = "w-full rounded-lg border-0 bg-white p-3 text-base text-black placeholder:text-black/55";

function PhotoInput({ photo, label, disabled }: { photo: Photo; label: string; disabled: boolean }) {
  return <input type="file" accept="image/*" className="sr-only" aria-label={label} disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) photo.setFile(f); }} />;
}
function PhotoPick({ photo, label, disabled }: { photo: Photo; label: string; disabled: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {photo.preview && <img src={photo.preview} alt="Your photo" className="size-16 -rotate-3 rounded-md border-4 border-white object-cover" />}
      <label className={`${pill} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2`}>{photo.file ? "Change photo" : label}<PhotoInput photo={photo} label={label} disabled={disabled} /></label>
      {photo.file && <button type="button" className="min-h-11 text-xs underline" onClick={() => photo.setFile(null)}>Remove</button>}
    </div>
  );
}
const Loading = ({ q }: { q: { isPending: boolean; isError: boolean } }) => q.isPending ? <div role="status" aria-label="Loading" className="wc-tg-wait h-40 rounded-2xl bg-card" /> : q.isError ? <p role="alert" className="text-sm">Couldn't load this. Try again in a bit.</p> : null;
const Title = ({ children }: { children: ReactNode }) => <h2 className="mt-3 font-display text-lg font-bold">{children}</h2>;

/** Sends the photo first (if there is one), then saves. */
function useSend(userId: string, done: () => void) {
  const { save } = useActs(done);
  const up = useMutation({ mutationFn: async (file: File) => upload(userId, await shrink(file)), onError: problem });
  return {
    busy: save.isPending || up.isPending,
    send: (file: File | null, make: (path: string | null) => Parameters<typeof save.mutate>[0]) => { if (file) up.mutate(file, { onSuccess: (path) => save.mutate(make(path)) }); else save.mutate(make(null)); },
  };
}
/** Re-draws now and then so countdowns keep moving. */
function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
/** How far along something is, from 0 to 1. */
const along = (from: string, to: string, now: number) => { const a = Date.parse(from), b = Date.parse(to); return a < b ? Math.min(1, Math.max(0, (now - a) / (b - a))) : 0; };
function left(to: string, now: number): [number, string] {
  const minutes = Math.max(0, Math.ceil((Date.parse(to) - now) / 60_000)), hours = Math.ceil(minutes / 60), days = Math.floor(minutes / 1440);
  const [n, word] = minutes < 60 ? [minutes, "minute"] : hours < 48 ? [hours, "hour"] : [days, "day"];
  return [n, n === 1 ? word : `${word}s`];
}
const stillMotion = () => typeof matchMedia !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The colored panel at the top. The form stays folded away until somebody wants it. */
function Hero({ title, line, cta, ideas, onIdea, open, setOpen, children }: { title: string; line: string; cta: string; ideas?: string[]; onIdea?: (idea: string) => void; open: boolean; setOpen: (v: boolean) => void; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-4 rounded-2xl bg-[var(--tg)] p-5 text-black">
      <div><h2 className="font-display text-3xl font-extrabold leading-none">{title}</h2><p className="mt-2 text-sm">{line}</p></div>
      {open ? <div className="wc-tg-rise grid grid-cols-1 gap-3">{children}<button type="button" className="min-h-11 w-fit text-xs underline" onClick={() => setOpen(false)}>Never mind</button></div> : <>
        <button type="button" className={ink} onClick={() => setOpen(true)}>{cta}</button>
        {!!ideas?.length && <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" aria-label="Ideas" role="group">{ideas.map((i) => <button key={i} type="button" className={`${pill} shrink-0 border-black/35`} onClick={() => { onIdea?.(i); setOpen(true); }}>{i}</button>)}</div>}
      </>}
    </section>
  );
}

const TAKES = ["My most unpopular opinion:", "Nobody talks about how", "I'd never admit it, but", "The most overrated thing is", "I still think about"];
function Split({ post }: { post: Blind }) {
  const yes = post.yes ?? 0, all = yes + (post.no ?? 0), share = all ? Math.round((yes / all) * 100) : 0;
  if (!all) return <p role="status" className="text-sm font-bold">No votes yet</p>;
  const sided = post.vote === null || all < 3 || yes * 2 === all ? null : post.vote === yes * 2 > all ? "You're with the crowd." : "You're in the minority.";
  return (
    <div role="status" className="grid gap-2">
      <div aria-hidden className="flex h-3 gap-1 overflow-hidden rounded-full">{share > 0 && <span className="wc-tg-grow origin-left rounded-full bg-[var(--tg)]" style={{ width: `${share}%` }} />}{share < 100 && <span className="flex-1 rounded-full bg-foreground/20" />}</div>
      <p className="text-sm"><strong>{share}% agree</strong><span className="text-muted-foreground"> from {all} {all === 1 ? "vote" : "votes"}{sided && `. ${sided}`}</span></p>
    </div>
  );
}
function BlindPosts({ userId }: { userId: string }) {
  const posts = useTogether("blind", userId);
  const { act } = useActs();
  const [body, setBody] = useState("");
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setBody(""); photo.setFile(null); setOpen(false); });
  const all = posts.data ?? [], deck = all.filter((p) => !p.by && p.id !== held);
  // The card you just voted on stays put, so you see who it was before moving on.
  const top = all.find((p) => p.id === held) ?? deck[0], shown = !!top?.by, rest = all.filter((p) => p.by && p.id !== held);
  const waiting = act.isPending || (!!top && held === top.id && !shown && posts.isFetching);
  const vote = (up: boolean) => { if (!top || shown || waiting) return; setHeld(top.id); act.mutate({ act: "vote", id: top.id, up }, { onError: () => setHeld(null) }); };
  const drop = () => { if (from.current === null) return; from.current = null; const far = pull; setPull(0); if (Math.abs(far) > 90) vote(far > 0); };
  return <>
    <Hero title="Say it blind." line="Your name stays hidden until people vote." cta="WRITE ONE" ideas={TAKES} onIdea={(i) => setBody(`${i} `)} open={open} setOpen={setOpen}>
      <form className="grid grid-cols-1 gap-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(photo.file, (path) => ({ kind: "blind", body: body.trim(), photo: path })); }}>
        <textarea aria-label="Blind post" rows={3} maxLength={280} placeholder="Say it without your name" value={body} onChange={(e) => setBody(e.target.value)} className={paper} />
        <PhotoPick photo={photo} label="Add a photo" disabled={busy} />
        <button type="submit" disabled={busy || !body.trim()} className={ink}>{busy ? "CHECKING…" : "POST BLIND"}</button>
      </form>
    </Hero>
    <Loading q={posts} />
    {top && <section aria-label="Vote" className="grid grid-cols-1 gap-3">
      <div className="relative" style={{ paddingBottom: Math.min(deck.length, 2) * 8 }}>
        {deck.length > (shown ? 0 : 1) && <div aria-hidden className="absolute inset-x-4 bottom-0 top-8 rounded-2xl border border-border bg-card opacity-60" />}
        <article key={`${top.id}-${shown}`} className={`relative grid min-h-72 touch-pan-y select-none grid-cols-1 content-between gap-5 rounded-2xl border border-border bg-card p-5 ${shown ? "wc-tg-flip" : "wc-tg-rise"}`}
          style={pull ? { transform: `translateX(${pull}px) rotate(${pull / 24}deg)`, animation: "none" } : { transition: "transform 200ms ease-out" }}
          onPointerDown={(e) => { if (!shown && !waiting && e.isPrimary) { from.current = e.clientX; e.currentTarget.setPointerCapture?.(e.pointerId); } }}
          onPointerMove={(e) => { if (from.current !== null) setPull(e.clientX - from.current); }}
          onPointerUp={drop} onPointerCancel={() => { from.current = null; setPull(0); }}>
          {top.by ? <div className="wc-tg-rise"><By person={top.by} note="said this" /></div> : <p className="flex items-center gap-2 text-sm font-bold"><span aria-hidden className="grid size-8 place-items-center rounded-full bg-[var(--tg)] font-display text-base text-black">?</span><span>Who said this?</span></p>}
          <div className="grid grid-cols-1 gap-4">
            {top.photo && <img src={top.photo} alt="" draggable={false} className="max-h-80 w-full rounded-lg object-cover" />}
            <p className={`whitespace-pre-wrap break-words font-display font-bold leading-tight ${top.body.length > 90 ? "text-xl" : "text-3xl"}`}>{top.body}</p>
          </div>
          {shown ? <Split post={top} /> : <p className="text-xs text-muted-foreground">{waiting ? "Finding out who…" : "Swipe right for yes, left for no."}</p>}
          {Math.abs(pull) > 30 && <span aria-hidden className={`absolute top-5 rounded-md border-2 border-current bg-card px-3 py-1 font-display text-xl font-extrabold ${pull > 0 ? "left-5 -rotate-12" : "right-5 rotate-12"}`}>{pull > 0 ? "YES" : "NOPE"}</span>}
        </article>
      </div>
      {shown ? <button type="button" className="min-h-12 rounded-full bg-primary text-xs font-bold tracking-wider text-primary-foreground" onClick={() => setHeld(null)}>{deck.length ? `NEXT ONE (${deck.length} LEFT)` : "DONE"}</button>
        : <div className="grid grid-cols-2 gap-3"><button type="button" disabled={waiting} className="min-h-12 rounded-full border border-border text-xs font-bold tracking-wider disabled:opacity-40" onClick={() => vote(false)}>DISAGREE</button><button type="button" disabled={waiting} className="min-h-12 rounded-full bg-[var(--tg)] text-xs font-bold tracking-wider text-black disabled:opacity-40" onClick={() => vote(true)}>AGREE</button></div>}
      <Tidy kind="blind" id={top.id} canRemove={top.can_remove} mine={top.mine} />
    </section>}
    {posts.data && !top && <p className="py-2 text-sm text-muted-foreground">{all.length ? "You've voted on everything. Your turn to give them something." : "No blind posts yet. Go first."}</p>}
    {!!rest.length && <><Title>Names revealed</Title>{rest.map((p) => <article key={p.id} className={card}>
      <By person={p.by!} note={p.mine ? "(you)" : undefined} />
      {p.photo && <img src={p.photo} alt="" loading="lazy" className="max-h-96 w-full rounded-lg object-cover" />}
      <p className="whitespace-pre-wrap break-words">{p.body}</p>
      <Split post={p} />
      <Tidy kind="blind" id={p.id} canRemove={p.can_remove} mine={p.mine} />
    </article>)}</>}
  </>;
}

const TOPICS = ["The view right now", "Shoes today", "Last thing you ate", "Something blue", "Your desk, no cleaning"];
function ChainCard({ userId, chain }: { userId: string; chain: Chain }) {
  const links = chain.links ?? [], last = links.length - 1;
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [caption, setCaption] = useState("");
  const strip = useRef<HTMLOListElement>(null);
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setCaption(""); photo.setFile(null); setPicked(null); });
  const at = Math.min(picked ?? last, last), now = links[at];
  useEffect(() => {
    if (!playing) return;
    if (at >= last) { const t = setTimeout(() => setPlaying(false), 900); return () => clearTimeout(t); }
    const t = setTimeout(() => setPicked(at + 1), 900);
    return () => clearTimeout(t);
  }, [playing, at, last]);
  // Keeps the current frame in view without moving the page itself.
  useEffect(() => { const s = strip.current, f = s?.children[at] as HTMLElement | undefined; if (s && f) s.scrollLeft = f.offsetLeft - s.clientWidth / 2 + f.clientWidth / 2; }, [at]);
  if (!now) return null;
  return (
    <article className="grid grid-cols-1 gap-4 overflow-hidden rounded-2xl border border-border bg-card pt-5">
      <div className="flex items-center justify-between gap-3 px-5"><h2 className="min-w-0 break-words font-display text-xl font-bold leading-tight">{chain.topic}</h2>
        {last > 0 && <button type="button" className={`${pill} shrink-0 gap-2 border-border`} onClick={() => { if (playing) setPlaying(false); else { setPicked(0); setPlaying(true); } }}>{playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}{playing ? "Stop" : "Play"}</button>}</div>
      <div className="relative mx-5 aspect-[4/5] overflow-hidden rounded-lg bg-black">
        {photo.preview ? <img src={photo.preview} alt="Your photo" className="size-full object-cover" /> : now.photo ? <img key={now.id} src={now.photo} alt={now.caption || `Photo by ${now.by.username}`} className="wc-tg-snap size-full object-cover" /> : <p className="grid size-full place-items-center text-sm text-white">This photo couldn't load</p>}
        <span className="absolute right-3 top-3 rounded-full bg-black/75 px-3 py-1 text-xs font-bold tabular-nums text-white">{photo.preview ? "Yours" : `${at + 1} of ${links.length}`}</span>
      </div>
      {photo.preview ? <form className="wc-tg-rise grid grid-cols-1 gap-3 px-5" onSubmit={(e) => { e.preventDefault(); if (photo.file) send(photo.file, (path) => ({ kind: "link", chain: chain.id, caption: caption.trim(), photo: path! })); }}>
        <input aria-label="Caption" maxLength={120} placeholder="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} className={field} />
        <div className="flex items-center gap-4"><button type="submit" disabled={busy} className="min-h-12 rounded-full bg-[var(--tg)] px-6 text-xs font-bold tracking-wider text-black disabled:opacity-40">{busy ? "CHECKING…" : "ADD TO CHAIN"}</button><button type="button" disabled={busy} className={quiet} onClick={() => photo.setFile(null)}>Never mind</button></div>
      </form> : <div className="grid grid-cols-1 gap-2 px-5"><By person={now.by} />{now.caption && <p className="break-words text-sm">{now.caption}</p>}<Tidy key={now.id} kind="link" id={now.id} canRemove={now.can_remove} mine={now.by.id === userId} /></div>}
      <div className="wc-tg-film bg-black py-5">
        <ol ref={strip} className="relative flex gap-2 overflow-x-auto px-5">
          {links.map((l, i) => <li key={l.id} className="shrink-0"><button type="button" aria-label={`Photo ${i + 1} by ${l.by.username}`} aria-current={i === at ? "true" : undefined} onClick={() => { setPlaying(false); photo.setFile(null); setPicked(i); }} className={`block h-20 w-16 overflow-hidden rounded-sm border-2 ${i === at && !photo.preview ? "border-[var(--tg)]" : "border-transparent opacity-60"}`}>{l.photo && <img src={l.photo} alt="" loading="lazy" className="size-full object-cover" />}</button></li>)}
          {chain.can_add && <li className="shrink-0"><label className="grid h-20 w-24 cursor-pointer place-items-center rounded-sm bg-[var(--tg)] px-2 text-center font-display text-sm font-extrabold leading-tight text-black focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-white">Your turn<PhotoInput photo={photo} label="Add the next photo" disabled={busy} /></label></li>}
        </ol>
      </div>
      {!chain.can_add && <p className="-mt-1 px-5 pb-4 text-xs text-muted-foreground">{links.length >= 50 ? "This chain is full." : "The next photo comes from a friend of whoever posted last."}</p>}
    </article>
  );
}
function Chains({ userId }: { userId: string }) {
  const chains = useTogether("chains", userId);
  const [topic, setTopic] = useState("");
  const [open, setOpen] = useState(false);
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setTopic(""); photo.setFile(null); setOpen(false); });
  return <>
    <Hero title="Pass it on." line="You post one photo. A friend adds the next, then one of their friends." cta="START A CHAIN" ideas={TOPICS} onIdea={setTopic} open={open} setOpen={setOpen}>
      <form className="grid grid-cols-1 gap-3" onSubmit={(e) => { e.preventDefault(); if (topic.trim() && photo.file) send(photo.file, (path) => ({ kind: "chain", body: topic.trim(), caption: "", photo: path! })); }}>
        <input aria-label="Chain topic" maxLength={60} placeholder="What's the chain about?" value={topic} onChange={(e) => setTopic(e.target.value)} className={paper} />
        <PhotoPick photo={photo} label="First photo" disabled={busy} />
        <button type="submit" disabled={busy || !topic.trim() || !photo.file} className={ink}>{busy ? "CHECKING…" : "START IT"}</button>
      </form>
    </Hero>
    <Loading q={chains} />
    {chains.data?.length === 0 && <p className="py-2 text-sm text-muted-foreground">No chains yet from you or your friends. Pick an idea above and take the first photo.</p>}
    {chains.data?.map((c) => <ChainCard key={c.id} userId={userId} chain={c} />)}
  </>;
}

const sheet = "wc-tg-sheet rounded-lg p-5 text-black";
function Envelope({ by, onOpen }: { by: Person; onOpen: () => void }) {
  const [going, setGoing] = useState(false);
  useEffect(() => { if (!going) return; const t = setTimeout(onOpen, stillMotion() ? 0 : 750); return () => clearTimeout(t); }, [going]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button type="button" data-open={going} disabled={going} onClick={() => setGoing(true)} className="wc-tg-env relative block aspect-[8/5] w-full rounded-lg text-black">
      <span aria-hidden className="wc-tg-slip" /><span aria-hidden className="wc-tg-pocket" /><span aria-hidden className="wc-tg-flap" />
      <span aria-hidden className="wc-tg-seal grid place-items-center font-display text-xl font-extrabold uppercase text-white">{by.username[0]}</span>
      <span className="absolute inset-x-0 bottom-5 z-10 grid gap-1 text-center"><span className="truncate px-6 text-sm">From <strong>@{by.username}</strong></span><span className="text-xs font-bold tracking-wider">OPEN LETTER</span></span>
    </button>
  );
}
function SlowMail({ userId }: { userId: string }) {
  const mail = useTogether("mail", userId);
  const { act } = useActs();
  const now = useNow();
  const [to, setTo] = useState("");
  const [body, setBody] = useState("");
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { save } = useActs(() => { setBody(""); setTo(""); setWriting(false); toast.success("Your letter is on its way."); });
  const m = mail.data, fresh = m?.inbox.filter((l) => !l.read || l.id === open) ?? [], old = m?.inbox.filter((l) => l.read && l.id !== open) ?? [];
  return <>
    <Hero title="Worth the wait." line="Write to a friend. It takes one to two days to get there." cta="WRITE A LETTER" open={writing} setOpen={setWriting}>
      <form className="grid grid-cols-1 gap-3" onSubmit={(e) => { e.preventDefault(); if (to && body.trim()) save.mutate({ kind: "letter", to, body: body.trim() }); }}>
        <select aria-label="Who is it for?" value={to} onChange={(e) => setTo(e.target.value)} className={`${paper} [color-scheme:light]`}><option value="">Who is it for?</option>{m?.friends.map((f) => <option key={f.id} value={f.id}>@{f.username}</option>)}</select>
        <textarea aria-label="Your letter" rows={8} maxLength={2000} placeholder="Take your time" value={body} onChange={(e) => setBody(e.target.value)} className="wc-tg-sheet wc-tg-lines w-full rounded-lg border-0 px-4 text-base text-black placeholder:text-black/55" />
        {m && !m.friends.length && <p className="text-sm">You can write to people who follow you back.</p>}
        <button type="submit" disabled={save.isPending || !to || !body.trim()} className={ink}>{save.isPending ? "CHECKING…" : "SEND LETTER"}</button>
      </form>
    </Hero>
    <Loading q={mail} />
    {m && !m.inbox.length && <p className="py-2 text-sm text-muted-foreground">Your mailbox is empty. Send a letter and you might get one back.</p>}
    {fresh.map((l) => !l.here ? <article key={l.id} className={card}><By person={l.by} note="sent you a letter" /><p className="flex items-center gap-2 text-sm text-muted-foreground"><MailIcon aria-hidden className="wc-tg-drift size-5" />On its way. You can't open it yet.</p></article>
      : open === l.id ? <article key={l.id} className="grid grid-cols-1 gap-3"><div className={`${sheet} wc-tg-unfold`}><p className="text-xs">{day(l.at)}</p><p className="mt-3 whitespace-pre-wrap break-words leading-relaxed">{l.body}</p><p className="mt-5 font-display font-bold">@{l.by.username}</p></div><Tidy kind="letter" id={l.id} canRemove /></article>
      : <Envelope key={l.id} by={l.by} onOpen={() => { setOpen(l.id); act.mutate({ act: "read", id: l.id }); }} />)}
    {!!old.length && <><Title>Keepsakes</Title>{old.map((l) => <details key={l.id} className="rounded-xl border border-border bg-card"><summary className="cursor-pointer p-4 text-sm"><strong>@{l.by.username}</strong> <span className="text-muted-foreground">{day(l.at)}</span></summary><div className="grid grid-cols-1 gap-3 px-4 pb-4"><p className={`${sheet} whitespace-pre-wrap break-words leading-relaxed`}>{l.body}</p><Tidy kind="letter" id={l.id} canRemove /></div></details>)}</>}
    {!!m?.sent.length && <><Title>You sent</Title>
      {m.sent.map((l) => { const [n, unit] = left(l.arrives_at, now); return <details key={l.id} className="rounded-xl border border-border bg-card"><summary className="cursor-pointer p-4 text-sm">To <strong>@{l.to.username}</strong><span className="text-muted-foreground">{l.here ? ", arrived" : `, about ${n} ${unit} to go`}</span>
        {!l.here && <span aria-hidden className="relative mt-4 block h-5"><span className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-foreground/25" /><span className="absolute top-0 -translate-x-1/2 bg-card px-1 text-[var(--tg)]" style={{ left: `${5 + along(l.at, l.arrives_at, now) * 90}%` }}><MailIcon className="size-5" /></span></span>}
      </summary><div className="grid grid-cols-1 gap-3 px-4 pb-4"><p className={`${sheet} whitespace-pre-wrap break-words text-sm`}>{l.body}</p>{!l.here && <Tidy kind="letter" id={l.id} canRemove mine />}</div></details>; })}</>}
  </>;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function later(months: number) { const d = new Date(), date = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + months); d.setDate(Math.min(date, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return ymd(d); }
const LATER: [string, number][] = [["1 month", 1], ["6 months", 6], ["1 year", 12], ["5 years", 59]];
const MEMORIES = ["Right now I'm really into", "This year I want to", "I bet by then", "Don't forget about"];
function Capsules({ userId }: { userId: string }) {
  const capsules = useTogether("capsules", userId);
  const now = useNow();
  const [body, setBody] = useState("");
  const [date, setDate] = useState("");
  const [open, setOpen] = useState(false);
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setBody(""); setDate(""); photo.setFile(null); setOpen(false); toast.success("Sealed. See you then."); });
  const all = capsules.data ?? [], opened = all.filter((c) => c.open), sealed = all.filter((c) => !c.open);
  return <>
    <Hero title="Do not open." line="Seal something for later. Nobody can open it early, not even you." cta="MAKE A CAPSULE" ideas={MEMORIES} onIdea={(i) => setBody(`${i} `)} open={open} setOpen={setOpen}>
      <form className="grid grid-cols-1 gap-3" onSubmit={(e) => { e.preventDefault(); if (body.trim() && date) send(photo.file, (path) => ({ kind: "capsule", body: body.trim(), at: new Date(`${date}T09:00`).toISOString(), photo: path })); }}>
        <textarea aria-label="Time capsule" rows={4} maxLength={1000} placeholder="What should future you remember?" value={body} onChange={(e) => setBody(e.target.value)} className={paper} />
        <PhotoPick photo={photo} label="Add a photo" disabled={busy} />
        <div role="group" aria-label="Open it in" className="flex flex-wrap gap-2">{LATER.map(([name, months]) => { const d = later(months); return <button key={name} type="button" aria-pressed={date === d} onClick={() => setDate(d)} className={`${pill} ${date === d ? "bg-black text-white" : "border-black/35"}`}>{name === "5 years" ? "Almost 5 years" : name}</button>; })}</div>
        <label className="grid grid-cols-1 gap-1 text-sm">Or pick the day<input type="date" min={ymd(new Date(Date.now() + 86_400_000))} value={date} onChange={(e) => setDate(e.target.value)} className={`${paper} [color-scheme:light]`} /></label>
        <p className="text-sm">Your friends can see it once it opens.</p>
        <button type="submit" disabled={busy || !body.trim() || !date} className={ink}>{busy ? "CHECKING…" : "SEAL IT"}</button>
      </form>
    </Hero>
    <Loading q={capsules} />
    {capsules.data?.length === 0 && <p className="py-2 text-sm text-muted-foreground">No capsules yet from you or your friends. Bury the first one.</p>}
    {!!opened.length && <><Title>Opened</Title>{opened.map((c) => <article key={c.id} className={card}>
      <By person={c.by} note={`sealed this on ${day(c.at)}`} />
      {c.photo && <img src={c.photo} alt="" loading="lazy" className="max-h-96 w-full rounded-lg object-cover" />}
      <p className="whitespace-pre-wrap break-words">{c.body}</p>
      <Tidy kind="capsule" id={c.id} canRemove={c.can_remove} mine={c.mine} />
    </article>)}</>}
    {!!sealed.length && <><Title>Still sealed</Title><ul className="grid grid-cols-2 gap-3">{sealed.map((c) => { const [n, unit] = left(c.opens_at, now); return <li key={c.id} className="grid grid-cols-1 content-start gap-3 rounded-2xl border border-border bg-card p-3">
      <div className="wc-tg-cap relative grid h-48 place-items-center overflow-hidden rounded-full border-2 border-[var(--tg)]">
        <span aria-hidden className="absolute inset-x-0 bottom-0 bg-[var(--tg)] opacity-35" style={{ height: `${8 + along(c.at, c.opens_at, now) * 92}%` }} />
        <p className="relative text-center"><Lock aria-hidden className="mx-auto mb-2 size-4" /><span className="block font-display text-4xl font-extrabold leading-none tabular-nums">{n ? n.toLocaleString("en-US") : "Now"}</span><span className="text-sm">{n ? unit : "any minute"}</span></p>
      </div>
      <By person={c.by} /><p className="text-xs text-muted-foreground">Opens {day(c.opens_at)}</p>
      {c.can_remove && <Tidy kind="capsule" id={c.id} canRemove mine={c.mine} />}
    </li>; })}</ul></>}
  </>;
}

// Each part has its own color. Text on top of it is always black.
const PARTS: Record<Tab, { name: string; color: string; Icon: typeof Lock; Page: (p: { userId: string }) => ReactNode }> = {
  blind: { name: "Blind", color: "#ff7a59", Icon: EyeOff, Page: BlindPosts },
  chains: { name: "Chains", color: "#ffd23f", Icon: Film, Page: Chains },
  mail: { name: "Mail", color: "#9cc3ff", Icon: MailIcon, Page: SlowMail },
  capsules: { name: "Capsules", color: "#6fe0b4", Icon: Hourglass, Page: Capsules },
};
export function Together({ userId, tab }: { userId: string; tab: Tab }) {
  const { color, Page } = PARTS[tab];
  return (
    <div style={{ "--tg": color } as CSSProperties}>
      <nav aria-label="Together" className="mt-6 grid grid-cols-4 gap-2">
        {(Object.keys(PARTS) as Tab[]).map((t) => { const { name, Icon, color: own } = PARTS[t]; return <Link key={t} to="/together" search={{ tab: t }} replace aria-current={t === tab ? "page" : undefined} style={t === tab ? { background: own } : undefined} className={`grid min-h-18 place-items-center content-center gap-1.5 rounded-2xl text-center text-xs font-bold ${t === tab ? "text-black" : "bg-card"}`}><Icon aria-hidden className="size-5" style={t === tab ? undefined : { color: own }} />{name}</Link>; })}
      </nav>
      <div key={tab} className="wc-tg-rise mt-3 grid grid-cols-1 gap-4"><Page userId={userId} /></div>
    </div>
  );
}

/** Friends sign your profile, once a day each. */
export function GuestbookSection({ ownerId, userId, tab = false }: { ownerId: string; userId: string; /** Has a tab to itself, so it says when there's nothing here. */ tab?: boolean }) {
  const book = useTogether("guestbook", userId, ownerId);
  const [body, setBody] = useState("");
  const [all, setAll] = useState(false);
  const { save } = useActs(() => setBody(""));
  const b = book.data;
  // The profile should never depend on this loading.
  if (!b || (!b.entries.length && !b.can_sign && ownerId !== userId)) return tab ? <p className="mt-6 text-sm text-muted-foreground">{book.isPending ? "Loading…" : b ? "Nobody has signed yet." : "Couldn't load the guestbook."}</p> : null;
  return (
    <section aria-label="Guestbook" className={`grid max-w-2xl grid-cols-1 gap-3 ${tab ? "mt-6" : "mt-8"}`}>
      {!tab && <h2 className="font-display text-sm font-bold">Guestbook</h2>}
      {b.can_sign && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) save.mutate({ kind: "guestbook", owner: ownerId, body: body.trim() }); }}>
        <input aria-label="Sign the guestbook" maxLength={200} placeholder="Leave a note" value={body} onChange={(e) => setBody(e.target.value)} className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-base" />
        <button type="submit" disabled={save.isPending || !body.trim()} className={smallButton}>{save.isPending ? "CHECKING…" : "SIGN"}</button>
      </form>}
      {!b.entries.length && <p className="text-sm text-muted-foreground">{ownerId === userId ? "Nobody has signed yet. Friends can leave a note here." : "Be the first to sign."}</p>}
      <ul className="grid grid-cols-1 gap-3">{b.entries.slice(0, all ? 50 : 3).map((e) => <li key={e.id} className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-card/90 p-3"><By person={e.by} note={day(e.at)} /><p className="break-words text-sm">{e.body}</p><Tidy kind="guestbook" id={e.id} canRemove={e.can_remove} mine={e.by.id === userId} /></li>)}</ul>
      {b.entries.length > 3 && !all && <button type="button" className={`${quiet} w-fit`} onClick={() => setAll(true)}>Show all {b.entries.length}</button>}
    </section>
  );
}
