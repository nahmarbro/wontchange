import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Lock, Mail as MailIcon } from "lucide-react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { smallButton } from "@/components/ProfileMinds";
import { liveAvatar } from "@/components/useLiveRoom";
import { problem, shrink, upload, useActs, useTogether } from "@/components/useTogether";
import type { Person, Tab } from "@/lib/together";

const card = "grid gap-3 rounded-xl border border-border bg-card p-4";
const field = "w-full rounded-md border border-border bg-background p-3 text-base";
const main = "w-fit bg-primary px-5 py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40";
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
  if (ask === "report") return <p className="flex flex-wrap gap-3 text-xs">What's wrong?{["Mean or bullying", "Not okay for kids", "Something else"].map((r) => <button key={r} type="button" disabled={act.isPending} className={quiet} onClick={() => { act.mutate({ act: "report", kind, id, reason: r }); setAsk(null); }}>{r}</button>)}<button type="button" className={quiet} onClick={() => setAsk(null)}>Cancel</button></p>;
  return <p className="flex gap-4">{canRemove && <button type="button" className={quiet} onClick={() => setAsk("remove")}>Delete</button>}{!mine && <button type="button" className={quiet} onClick={() => setAsk("report")}>Report</button>}</p>;
}

function usePhoto() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => { if (!file) { setPreview(null); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  return { file, preview, setFile };
}
function PhotoPick({ photo, label, disabled }: { photo: ReturnType<typeof usePhoto>; label: string; disabled: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {photo.preview && <img src={photo.preview} alt="Your photo" className="size-16 rounded-lg object-cover" />}
      <label className={`${smallButton} cursor-pointer`}>{photo.file ? "CHANGE PHOTO" : label}<input type="file" accept="image/*" className="sr-only" aria-label={label} disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) photo.setFile(f); }} /></label>
      {photo.file && <button type="button" className={quiet} onClick={() => photo.setFile(null)}>Remove</button>}
    </div>
  );
}
const Loading = ({ q }: { q: { isPending: boolean; isError: boolean } }) => q.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : q.isError ? <p role="alert" className="text-sm">Couldn't load this. Try again in a bit.</p> : null;

/** Sends the photo first (if there is one), then saves. */
function useSend(userId: string, done: () => void) {
  const { save } = useActs(done);
  const up = useMutation({ mutationFn: async (file: File) => upload(userId, await shrink(file)), onError: problem });
  return {
    busy: save.isPending || up.isPending,
    send: (file: File | null, make: (path: string | null) => Parameters<typeof save.mutate>[0]) => { if (file) up.mutate(file, { onSuccess: (path) => save.mutate(make(path)) }); else save.mutate(make(null)); },
  };
}

function BlindPosts({ userId }: { userId: string }) {
  const posts = useTogether("blind", userId);
  const { act } = useActs();
  const [body, setBody] = useState("");
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setBody(""); photo.setFile(null); });
  return <>
    <form className={card} onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(photo.file, (path) => ({ kind: "blind", body: body.trim(), photo: path })); }}>
      <textarea aria-label="Blind post" rows={3} maxLength={280} placeholder="Say it without your name" value={body} onChange={(e) => setBody(e.target.value)} className={field} />
      <PhotoPick photo={photo} label="ADD A PHOTO" disabled={busy} />
      <p className="text-xs text-muted-foreground">People see your name after they vote.</p>
      <button type="submit" disabled={busy || !body.trim()} className={main}>{busy ? "CHECKING…" : "POST BLIND"}</button>
    </form>
    <Loading q={posts} />
    {posts.data?.length === 0 && <p className="text-sm text-muted-foreground">No blind posts yet. Go first.</p>}
    {posts.data?.map((p) => {
      const all = (p.yes ?? 0) + (p.no ?? 0), share = all ? Math.round(((p.yes ?? 0) / all) * 100) : 0;
      return <article key={p.id} className={card}>
        {p.by ? <By person={p.by} note={p.mine ? "(you)" : undefined} /> : <p className="text-sm font-bold text-muted-foreground">Who said this?</p>}
        {p.photo && <img src={p.photo} alt="" loading="lazy" className="max-h-96 w-full rounded-lg object-cover" />}
        <p className="whitespace-pre-wrap break-words">{p.body}</p>
        {p.by ? <p role="status" className="text-sm"><strong>{all ? `${share}% agree` : "No votes yet"}</strong>{all > 0 && <span className="text-muted-foreground"> from {all} {all === 1 ? "vote" : "votes"}</span>}</p>
          : <div className="flex gap-2"><button type="button" disabled={act.isPending} className={smallButton} onClick={() => act.mutate({ act: "vote", id: p.id, up: true })}>AGREE</button><button type="button" disabled={act.isPending} className={smallButton} onClick={() => act.mutate({ act: "vote", id: p.id, up: false })}>DISAGREE</button></div>}
        <Tidy kind="blind" id={p.id} canRemove={p.can_remove} mine={p.mine} />
      </article>;
    })}
  </>;
}

function AddLink({ userId, chain }: { userId: string; chain: string }) {
  const [caption, setCaption] = useState("");
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setCaption(""); photo.setFile(null); });
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (photo.file) send(photo.file, (path) => ({ kind: "link", chain, caption: caption.trim(), photo: path! })); }}>
      <PhotoPick photo={photo} label="ADD THE NEXT PHOTO" disabled={busy} />
      {photo.file && <><input aria-label="Caption" maxLength={120} placeholder="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} className={field} /><button type="submit" disabled={busy} className={main}>{busy ? "CHECKING…" : "ADD TO CHAIN"}</button></>}
    </form>
  );
}
function Chains({ userId }: { userId: string }) {
  const chains = useTogether("chains", userId);
  const [topic, setTopic] = useState("");
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setTopic(""); photo.setFile(null); });
  return <>
    <form className={card} onSubmit={(e) => { e.preventDefault(); if (topic.trim() && photo.file) send(photo.file, (path) => ({ kind: "chain", body: topic.trim(), caption: "", photo: path! })); }}>
      <input aria-label="Chain topic" maxLength={60} placeholder="What's the chain about?" value={topic} onChange={(e) => setTopic(e.target.value)} className={field} />
      <PhotoPick photo={photo} label="FIRST PHOTO" disabled={busy} />
      <p className="text-xs text-muted-foreground">A friend adds the next photo, then one of their friends, and it keeps going.</p>
      <button type="submit" disabled={busy || !topic.trim() || !photo.file} className={main}>{busy ? "CHECKING…" : "START A CHAIN"}</button>
    </form>
    <Loading q={chains} />
    {chains.data?.length === 0 && <p className="text-sm text-muted-foreground">No chains yet from you or your friends.</p>}
    {chains.data?.map((c) => <article key={c.id} className={card}>
      <h2 className="font-display text-lg font-bold">{c.topic}</h2>
      <ol className="flex snap-x gap-3 overflow-x-auto pb-2">
        {(c.links ?? []).map((l) => <li key={l.id} className="grid w-44 shrink-0 snap-start content-start gap-2">{l.photo ? <img src={l.photo} alt={l.caption || `Photo by ${l.by.username}`} loading="lazy" className="aspect-[3/4] w-full rounded-lg object-cover" /> : <div className="aspect-[3/4] rounded-lg bg-muted" />}<By person={l.by} />{l.caption && <p className="break-words text-sm">{l.caption}</p>}<Tidy kind="link" id={l.id} canRemove={l.can_remove} mine={l.by.id === userId} /></li>)}
      </ol>
      {c.can_add ? <AddLink userId={userId} chain={c.id} /> : <p className="text-xs text-muted-foreground">The next photo comes from a friend of whoever posted last.</p>}
    </article>)}
  </>;
}

function SlowMail({ userId }: { userId: string }) {
  const mail = useTogether("mail", userId);
  const { act } = useActs();
  const [to, setTo] = useState("");
  const [body, setBody] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { save } = useActs(() => { setBody(""); setTo(""); toast.success("Your letter is on its way."); });
  const m = mail.data;
  return <>
    <form className={card} onSubmit={(e) => { e.preventDefault(); if (to && body.trim()) save.mutate({ kind: "letter", to, body: body.trim() }); }}>
      <select aria-label="Who is it for?" value={to} onChange={(e) => setTo(e.target.value)} className={field}><option value="">Who is it for?</option>{m?.friends.map((f) => <option key={f.id} value={f.id}>@{f.username}</option>)}</select>
      <textarea aria-label="Your letter" rows={6} maxLength={2000} placeholder="Take your time" value={body} onChange={(e) => setBody(e.target.value)} className={field} />
      <p className="text-xs text-muted-foreground">{m && !m.friends.length ? "You can write to people who follow you back." : "It takes one to two days to arrive."}</p>
      <button type="submit" disabled={save.isPending || !to || !body.trim()} className={main}>{save.isPending ? "CHECKING…" : "SEND LETTER"}</button>
    </form>
    <Loading q={mail} />
    {m && <section className="grid gap-3"><h2 className="font-display text-sm font-bold">For you</h2>
      {!m.inbox.length && <p className="text-sm text-muted-foreground">No letters yet.</p>}
      {m.inbox.map((l) => <article key={l.id} className={card}>
        <By person={l.by} note={l.here ? `wrote this on ${day(l.at)}` : "sent you a letter"} />
        {!l.here ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><MailIcon aria-hidden className="size-4" />On its way. You can't open it yet.</p>
          : l.read || open === l.id ? <><p className="whitespace-pre-wrap break-words">{l.body}</p><Tidy kind="letter" id={l.id} canRemove /></>
          : <button type="button" className={main} onClick={() => { setOpen(l.id); act.mutate({ act: "read", id: l.id }); }}>OPEN LETTER</button>}
      </article>)}
    </section>}
    {!!m?.sent.length && <section className="grid gap-3"><h2 className="font-display text-sm font-bold">You sent</h2>
      {m.sent.map((l) => <details key={l.id} className={card}><summary className="cursor-pointer text-sm">To @{l.to.username}, {l.here ? "arrived" : "still travelling"}</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm">{l.body}</p>{!l.here && <div className="mt-3"><Tidy kind="letter" id={l.id} canRemove mine /></div>}</details>)}
    </section>}
  </>;
}

function Capsules({ userId }: { userId: string }) {
  const capsules = useTogether("capsules", userId);
  const [body, setBody] = useState("");
  const [date, setDate] = useState("");
  const photo = usePhoto();
  const { busy, send } = useSend(userId, () => { setBody(""); setDate(""); photo.setFile(null); toast.success("Sealed."); });
  const soonest = new Date(Date.now() + 86_400_000), least = `${soonest.getFullYear()}-${String(soonest.getMonth() + 1).padStart(2, "0")}-${String(soonest.getDate()).padStart(2, "0")}`;
  return <>
    <form className={card} onSubmit={(e) => { e.preventDefault(); if (body.trim() && date) send(photo.file, (path) => ({ kind: "capsule", body: body.trim(), at: new Date(`${date}T09:00`).toISOString(), photo: path })); }}>
      <textarea aria-label="Time capsule" rows={4} maxLength={1000} placeholder="What should future you remember?" value={body} onChange={(e) => setBody(e.target.value)} className={field} />
      <PhotoPick photo={photo} label="ADD A PHOTO" disabled={busy} />
      <label className="grid gap-1 text-sm">Open it on<input type="date" min={least} value={date} onChange={(e) => setDate(e.target.value)} className={field} /></label>
      <p className="text-xs text-muted-foreground">Nobody can open it early, not even you. Your friends can see it once it opens.</p>
      <button type="submit" disabled={busy || !body.trim() || !date} className={main}>{busy ? "CHECKING…" : "SEAL IT"}</button>
    </form>
    <Loading q={capsules} />
    {capsules.data?.length === 0 && <p className="text-sm text-muted-foreground">No capsules yet from you or your friends.</p>}
    {capsules.data?.map((c) => <article key={c.id} className={card}>
      <By person={c.by} note={c.open ? `sealed this on ${day(c.at)}` : undefined} />
      {c.open ? <>{c.photo && <img src={c.photo} alt="" loading="lazy" className="max-h-96 w-full rounded-lg object-cover" />}<p className="whitespace-pre-wrap break-words">{c.body}</p></> : <p className="flex items-center gap-2 text-sm"><Lock aria-hidden className="size-4" />Opens {day(c.opens_at)}</p>}
      {(c.open || c.can_remove) && <Tidy kind="capsule" id={c.id} canRemove={c.can_remove} mine={c.mine} />}
    </article>)}
  </>;
}

const LABELS: Record<Tab, string> = { blind: "Blind posts", chains: "Photo chains", mail: "Slow mail", capsules: "Time capsules" };
export function Together({ userId, tab }: { userId: string; tab: Tab }) {
  const Page = { blind: BlindPosts, chains: Chains, mail: SlowMail, capsules: Capsules }[tab];
  return (
    <>
      <nav aria-label="Together" className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(Object.keys(LABELS) as Tab[]).map((t) => <Link key={t} to="/together" search={{ tab: t }} replace aria-current={t === tab ? "page" : undefined} className={`grid min-h-11 place-items-center rounded-xl border px-2 text-center text-sm font-medium ${t === tab ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>{LABELS[t]}</Link>)}
      </nav>
      <div className="mt-6 grid grid-cols-1 gap-5"><Page key={tab} userId={userId} /></div>
    </>
  );
}

/** Friends sign your profile, once a day each. */
export function GuestbookSection({ ownerId, userId }: { ownerId: string; userId: string }) {
  const book = useTogether("guestbook", userId, ownerId);
  const [body, setBody] = useState("");
  const [all, setAll] = useState(false);
  const { save } = useActs(() => setBody(""));
  const b = book.data;
  // The profile should never depend on this loading.
  if (!b || (!b.entries.length && !b.can_sign && ownerId !== userId)) return null;
  return (
    <section aria-label="Guestbook" className="mt-8 grid max-w-2xl grid-cols-1 gap-3">
      <h2 className="font-display text-sm font-bold">Guestbook</h2>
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
