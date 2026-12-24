import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, Flame, Share, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { circleQuery, circleRpc, circleWithQuery, CODE, CONNECTOR_AT, dropInvite, inviteLink, sinceText, streakText, type CirclePerson } from "@/lib/circle";
import { useUser } from "@/lib/session";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
const main = "min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-transform active:scale-95 disabled:opacity-50";
const quiet = "min-h-11 rounded-full border border-border px-5 text-sm font-bold transition-[border-color,transform] hover:border-foreground active:scale-95 disabled:opacity-50";

function useCircleWork() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, args, done }: { name: string; args: Record<string, unknown>; done?: string }) => { await circleRpc(name, args); return done; },
    onSuccess: (done) => { if (done) toast.success(done); for (const key of ["circle", "circle-with"]) void qc.invalidateQueries({ queryKey: [key] }); window.dispatchEvent(new Event("wc61:activity")); },
    onError: problem,
  });
}

/** Your own link, to copy or send. */
export function InviteLink({ code, brought }: { code: string; brought: number }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = inviteLink(origin, code);
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success("Link copied"); } catch { toast.error("Couldn't copy. Press and hold the link to copy it."); } };
  const share = async () => { if (typeof navigator.share !== "function") return copy(); await navigator.share({ title: "WONTCHANGE", text: "Come join me on Wontchange", url }).catch(() => undefined); };
  return (
    <section aria-label="Your invite link" className="rounded-3xl bg-[#ffd400] p-6 text-black sm:p-8">
      <h2 className="font-display text-3xl font-extrabold leading-none sm:text-4xl">Bring your people</h2>
      <p className="mt-3 max-w-md text-base font-medium">When somebody joins with your link, you follow each other right away and they get asked into your Circle.</p>
      <div className="mt-5 flex items-center gap-3">
        <span aria-hidden className="flex gap-1.5">{Array.from({ length: CONNECTOR_AT }, (_, i) => <span key={i} className={`grid size-9 place-items-center rounded-full border-2 border-black ${i < brought ? "bg-black text-[#ffd400]" : ""}`}><UserPlus className="size-4" /></span>)}</span>
        <p className="text-sm font-bold">{brought >= CONNECTOR_AT ? "You're a Connector. It's on your profile." : `Bring in ${CONNECTOR_AT - brought}${brought ? " more" : ""} and get the Connector badge.`}</p>
      </div>
      <p className="mt-4 select-all break-all rounded-2xl bg-black/10 px-4 py-3 text-sm font-bold">{url.replace(/^https?:\/\//, "")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => void share()} className="flex min-h-12 items-center gap-2 rounded-full bg-black px-6 text-sm font-bold text-white transition-transform active:scale-95"><Share aria-hidden className="size-4" />Send it</button>
        <button type="button" onClick={() => void copy()} className="flex min-h-12 items-center gap-2 rounded-full border-2 border-black px-6 text-sm font-bold transition-transform active:scale-95"><Copy aria-hidden className="size-4" />Copy</button>
      </div>
    </section>
  );
}

function Person({ person, note, children }: { person: CirclePerson; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <Link to="/u/$username" params={{ username: person.username }} className="flex min-w-0 flex-1 basis-48 items-center gap-3">
        <ProfileAvatar src={person.avatar_url} name={person.name} className="size-12" />
        <span className="min-w-0"><span className="block truncate font-bold">{person.name}</span><span className={`block text-sm text-muted-foreground ${note ? "" : "truncate"}`}>{note ?? `@${person.username}`}</span></span>
      </Link>
      {children}
    </li>
  );
}
const heading = "mt-10 font-display text-xl font-extrabold";

export function CirclePage({ userId }: { userId: string }) {
  const home = useQuery(circleQuery(userId));
  const work = useCircleWork();
  const [leaving, setLeaving] = useState<string | null>(null);
  const d = home.data;
  if (home.isError) return <p role="alert" className="mt-8 text-sm text-muted-foreground">Your Circle didn't load. <button type="button" onClick={() => void home.refetch()} className="underline">Try again</button></p>;
  if (!d) return <div role="status" aria-label="Loading your Circle" className="wc-tg-wait mt-8 h-56 rounded-3xl bg-card" />;
  return (
    <>
      {d.asks.length > 0 && <section aria-label="Asking you" className="mt-8 rounded-3xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-extrabold">Asking you in</h2>
        <ul className="mt-2">{d.asks.map((p) => <Person key={p.id} person={p}>
          <span className="flex gap-2">
            <button type="button" disabled={work.isPending} aria-label={`Say yes to @${p.username}`} onClick={() => work.mutate({ name: "wc90_answer", args: { p_user: p.id, p_yes: true }, done: `@${p.username} is in your Circle.` })} className={main}>Yes</button>
            <button type="button" disabled={work.isPending} aria-label={`Say no to @${p.username}`} onClick={() => work.mutate({ name: "wc90_answer", args: { p_user: p.id, p_yes: false } })} className={quiet}>No</button>
          </span>
        </Person>)}</ul>
      </section>}
      <div className="mt-8"><InviteLink code={d.code} brought={d.brought.length} /></div>

      <h2 className={heading}>In your Circle{d.circle.length > 0 && <span className="ml-2 text-muted-foreground">{d.circle.length}</span>}</h2>
      {d.circle.length ? <ul className="mt-1 divide-y divide-border">{d.circle.map((p) => (
        <Person key={p.id} person={p} note={<>{sinceText(p.since).replace(/^s/, "S")}{p.streak > 1 && <span className="flex items-center gap-1 font-bold text-foreground"><Flame aria-hidden className="size-3.5 text-[#ff8a4c]" />{streakText(p.streak)}</span>}</>}>
          {leaving === p.id
            ? <span className="flex gap-2"><button type="button" disabled={work.isPending} onClick={() => { setLeaving(null); work.mutate({ name: "wc90_leave", args: { p_user: p.id } }); }} className={main}>Take out</button><button type="button" onClick={() => setLeaving(null)} className={quiet}>Keep</button></span>
            : <button type="button" aria-label={`Take @${p.username} out of your Circle`} onClick={() => setLeaving(p.id)} className="min-h-11 text-sm text-muted-foreground underline">Take out</button>}
        </Person>
      ))}</ul> : <p className="mt-2 max-w-md text-muted-foreground">Nobody yet. Open the profile of somebody who follows you back and tap Add to Circle, or send your link.</p>}
      <p className="mt-3 text-sm text-muted-foreground">Only you see this list. Nobody is told when you take them out.</p>

      {d.sent.length > 0 && <><h2 className={heading}>Waiting on them</h2><ul className="mt-1 divide-y divide-border">{d.sent.map((p) => <Person key={p.id} person={p}><button type="button" disabled={work.isPending} aria-label={`Take back your ask to @${p.username}`} onClick={() => work.mutate({ name: "wc90_leave", args: { p_user: p.id } })} className="min-h-11 text-sm text-muted-foreground underline">Take back</button></Person>)}</ul></>}
      {d.brought.length > 0 && <><h2 className={heading}>You brought in<span className="ml-2 text-muted-foreground">{d.brought.length}</span></h2><ul className="mt-1 divide-y divide-border">{d.brought.map((p) => <Person key={p.id} person={p} />)}</ul></>}
      {d.by && <label className="mt-10 flex items-start gap-3 text-sm"><input type="checkbox" checked={!d.hidden} disabled={work.isPending} onChange={(e) => work.mutate({ name: "wc90_hide", args: { p_on: !e.target.checked } })} className="mt-0.5 size-5 shrink-0 accent-primary" /><span>Show <strong>Brought in by @{d.by.username}</strong> on my profile</span></label>}
    </>
  );
}

/** On somebody else's profile, once you both follow each other. */
export function CircleButton({ userId, other, username }: { userId: string; other: string; username: string }) {
  const between = useQuery(circleWithQuery(userId, other)).data;
  const work = useCircleWork();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  // Following them back is what makes this button show up, and unfollowing takes it away.
  useEffect(() => {
    const look = () => { for (const key of ["circle", "circle-with"]) void qc.invalidateQueries({ queryKey: [key] }); };
    window.addEventListener("wc6:follows", look);
    return () => window.removeEventListener("wc6:follows", look);
  }, [qc]);
  if (!between || between.state === "none") return null;
  const pill = "wc-circle-button inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-bold disabled:opacity-50";
  if (between.state === "can_ask") return <button type="button" disabled={work.isPending} onClick={() => work.mutate({ name: "wc90_ask", args: { p_user: other }, done: `Asked @${username}. They're in when they say yes.` })} className={pill}>Add to Circle</button>;
  if (between.state === "asked") return <button type="button" disabled={work.isPending} onClick={() => work.mutate({ name: "wc90_answer", args: { p_user: other, p_yes: true }, done: `@${username} is in your Circle.` })} className={pill}>Join their Circle</button>;
  const leave = () => { setOpen(false); work.mutate({ name: "wc90_leave", args: { p_user: other } }); };
  return open
    ? <button type="button" disabled={work.isPending} onClick={leave} onBlur={() => setOpen(false)} className={pill}>{between.state === "in" ? "Take out of Circle" : "Take back"}</button>
    : <button type="button" onClick={() => setOpen(true)} className={pill}>{between.state === "sent" ? "Asked" : <>In your Circle{between.streak > 1 && <span className="inline-flex items-center gap-0.5"><Flame aria-hidden className="size-3.5" />{between.streak}<span className="sr-only"> days in a row</span></span>}</>}</button>;
}

/** Who brought them here, and how many people they've brought. */
export function BroughtBadges({ userId, other }: { userId: string; other: string }) {
  const theirs = useQuery(circleWithQuery(userId, other)).data;
  const mine = useQuery({ ...circleQuery(userId), enabled: userId === other }).data;
  const by = userId === other ? (mine?.hidden ? null : mine?.by) : theirs?.by, brought = userId === other ? mine?.brought.length ?? 0 : theirs?.brought ?? 0;
  const pill = "max-w-full truncate rounded-full border border-border px-2.5 py-1 text-xs font-bold";
  return <>
    {by && <Link to="/u/$username" params={{ username: by.username }} className={pill}>Brought in by @{by.username}</Link>}
    {brought >= CONNECTOR_AT && <span className="inline-flex items-center gap-1 rounded-full bg-[#ffd400] px-2.5 py-1 text-xs font-bold text-black"><UserPlus aria-hidden className="size-3.5" />Connector</span>}
    {brought > 0 && <span className={pill}>Brought in {brought} {brought === 1 ? "person" : "people"}</span>}
  </>;
}

/** A new account finishes its invite here, whichever browser it ends up signing in from. */
export function InviteClaim() {
  const { user } = useUser();
  const qc = useQueryClient();
  const tried = useRef<string | null>(null);
  const code = typeof user?.user_metadata?.invite === "string" ? user.user_metadata.invite : null, id = user?.id;
  useEffect(() => {
    if (!id || !code || !CODE.test(code) || tried.current === id) return;
    const key = `wc-invite-done-${id}`;
    try { if (localStorage.getItem(key)) return; } catch { /* The database only lets it count once anyway. */ }
    tried.current = id;
    circleRpc<CirclePerson | null>("wc90_claim", { p_code: code }).then((host) => {
      try { localStorage.setItem(key, "1"); } catch { /* Asked again next time, and nothing happens. */ }
      dropInvite();
      if (!host) return;
      toast.success(`You and @${host.username} follow each other now. They asked you into their Circle.`, { duration: 9000 });
      for (const k of ["circle", "circle-with", "feed"]) void qc.invalidateQueries({ queryKey: [k] });
      window.dispatchEvent(new Event("wc61:activity"));
    }, () => { tried.current = null; });
  }, [id, code, qc]);
  return null;
}
