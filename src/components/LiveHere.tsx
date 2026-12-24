import { useEffect, useRef, useState } from "react";
import { ArrowUp, X } from "lucide-react";
import { ProfileAvatar } from "@/components/ProfileBits";
import { PANEL, type LiveFound } from "@/lib/live";

type Act = { here(): Promise<LiveFound[]>; invite(userId: string): Promise<boolean> };
const SHOWN = 10_000;

/** Who's watching and could come up. Looks again when the count changes, and every 15 seconds in case one person left as another came. */
export function useHere(act: Act, watching: number, on: boolean) {
  const [here, setHere] = useState<LiveFound[] | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const ask = useRef(act);
  ask.current = act;
  useEffect(() => {
    if (!on) return;
    let going = true;
    const look = () => { if (!document.hidden) ask.current.here().then((all) => { if (going) setHere(all); }, () => undefined); };
    look();
    const t = setInterval(look, 15_000);
    return () => { going = false; clearInterval(t); };
  }, [on, watching]);
  const bringUp = (id: string) => {
    setSent((all) => [...all, id]);
    void ask.current.invite(id).then((ok) => { if (!ok) setSent((all) => all.filter((x) => x !== id)); });
  };
  return { here: here?.map((p) => ({ ...p, invited: p.invited || sent.includes(p.id) })) ?? null, bringUp };
}

/** The last person who came in, for a few seconds, with a button to bring them up. Nobody who was already here when you came. */
export function useJustJoined(here: LiveFound[] | null) {
  const known = useRef<Set<string> | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const ids = here?.map((p) => p.id).join() ?? null;
  useEffect(() => {
    if (ids === null) return;
    const now = ids ? ids.split(",") : [], before = known.current;
    known.current = new Set(now);
    const fresh = before && now.find((id) => !before.has(id));
    if (fresh) setJoined(fresh);
  }, [ids]);
  useEffect(() => { if (!joined) return; const t = setTimeout(() => setJoined(null), SHOWN); return () => clearTimeout(t); }, [joined]);
  return { person: here?.find((p) => p.id === joined) ?? null, dismiss: () => setJoined(null) };
}

export function BringUp({ person, full, onGo }: { person: LiveFound; full: boolean; onGo: () => void }) {
  return <button type="button" disabled={person.invited || full} aria-label={person.invited ? `Invited @${person.username}` : `Bring @${person.username} up`} onClick={onGo} className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-60 ${person.invited ? "bg-white/15 text-white" : "bg-white text-black"}`}>{!person.invited && <ArrowUp aria-hidden className="size-4" />}{person.invited ? "Invited" : "Bring up"}</button>;
}

export function JoinedBar({ person, full, avatar, onGo, onClose }: { person: LiveFound; full: boolean; avatar: string | null; onGo: () => void; onClose: () => void }) {
  return (
    <div role="status" className="wc-tg-rise flex items-center gap-2 rounded-2xl bg-white/15 py-2 pl-3 pr-1 text-sm">
      <ProfileAvatar src={avatar} name={person.username} className="size-9 text-xs" />
      <span className="min-w-0 flex-1 truncate"><strong>@{person.username}</strong> joined</span>
      <BringUp person={person} full={full} onGo={onGo} />
      <button type="button" aria-label="Hide" onClick={onClose} className="grid size-11 shrink-0 place-items-center"><X aria-hidden className="size-4" /></button>
    </div>
  );
}

export function HereNow({ here, full, avatar, onGo }: { here: LiveFound[]; full: boolean; avatar: (path: string | null) => string | null; onGo: (id: string) => void }) {
  if (!here.length) return null;
  return (
    <section aria-label="Here now">
      <h3 className="text-sm font-bold">Here now</h3>
      {full && <p className="text-white/75">The panel is full. Up to {PANEL} people fit.</p>}
      <ul className="mt-1 grid gap-1">{here.map((p) => <li key={p.id} className="flex items-center gap-2 py-1.5"><ProfileAvatar src={avatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="min-w-0 flex-1 truncate">@{p.username}</span><BringUp person={p} full={full} onGo={() => onGo(p.id)} /></li>)}</ul>
    </section>
  );
}
