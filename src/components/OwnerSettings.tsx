import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnnouncementForm } from "@/components/AnnouncementForm";
import { Entrance } from "@/components/Entrance";
import { LiveStaff } from "@/components/Live";
import { useOwnerChange } from "@/components/PinToFeed";
import { PASTELS } from "@/components/PolkaDots";
import { ownerColors, ownerRpc, useLooks, type OwnerLook, type OwnerStats } from "@/lib/owner";

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="grid gap-3 border-t border-border py-6 first:border-0 first:pt-0"><h2 className="font-display text-base font-bold">{title}</h2>{children}</section>;
function Switch({ label, note, on, busy, onChange }: { label: string; note?: string; on: boolean; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center gap-4 text-left text-sm">
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{note && <span className="block text-xs text-muted-foreground">{note}</span>}</span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-foreground" : "bg-foreground/20"}`}><span className={`absolute top-1 size-5 rounded-full transition-[left] ${on ? "left-6 bg-background" : "left-1 bg-foreground"}`} /></span>
    </button>
  );
}
/** Saves once you stop moving, not on every shade you slide past. */
function Swatch({ label, value, onPick }: { label: string; value: string; onPick: (color: string) => void }) {
  const [now, setNow] = useState<string | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), latest = useRef(onPick);
  latest.current = onPick;
  useEffect(() => () => clearTimeout(timer.current), []);
  const slide = (color: string) => { setNow(color); clearTimeout(timer.current); timer.current = setTimeout(() => { latest.current(color); setNow(null); }, 600); };
  return <label className="relative size-12 shrink-0 cursor-pointer rounded-full border-2 border-border focus-within:outline-2" style={{ background: now ?? value }}><input type="color" aria-label={label} value={now ?? value} onChange={(e) => slide(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" /></label>;
}

const NUMBERS: [keyof OwnerStats, string][] = [["members", "members"], ["joined_today", "joined today"], ["joined_week", "joined this week"], ["posts_today", "posts today"], ["stories_today", "stories today"], ["comments_today", "comments today"], ["lives_now", "lives on now"], ["in_lives", "people in lives now"], ["lives_today", "lives today"]];

/** Settings only the owner and co-owners see, each with their own look. The database checks it's really them on every change. */
export function OwnerSettings({ userId }: { userId: string }) {
  const looks = useLooks(), look = looks.find((l) => l.id === userId), owner = looks.find((l) => l.top), change = useOwnerChange(userId);
  const stats = useQuery({ queryKey: ["owner-stats"], queryFn: () => { const day = new Date(); day.setHours(0, 0, 0, 0); return ownerRpc("wc81_stats", { p_today: day.toISOString() }) as Promise<OwnerStats>; }, refetchInterval: 30_000, retry: false });
  const [tag, setTag] = useState<string | null>(null), [called, setCalled] = useState<string | null>(null), [trying, setTrying] = useState(false);
  if (!look) return null;
  const busy = change.isPending, set = (next: Partial<OwnerLook>) => change.mutate(next);
  const pill = "min-h-11 w-fit rounded-full border border-border px-5 text-sm font-bold disabled:opacity-40";
  return (
    <div>
      {trying && <div className="pointer-events-none fixed inset-0 z-50 bg-black/60"><Entrance name={look.called ?? `@${look.username}`} line="is here" colors={look.colors} onDone={() => setTrying(false)} /></div>}
      <Part title="Today">
        {stats.data ? <dl className="grid grid-cols-3 gap-2">{NUMBERS.map(([key, label]) => <div key={key} className="flex flex-col-reverse justify-end rounded-xl bg-card p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-display text-2xl font-extrabold tabular-nums">{stats.data[key].toLocaleString("en-US")}</dd></div>)}</dl>
          : <p className="text-sm text-muted-foreground">{stats.isError ? "Couldn't load your numbers." : "Loading…"}</p>}
      </Part>
      <Part title="Your look">
        <p className="text-3xl font-bold"><span className={look.name ? "wc-owner-name" : ""} style={ownerColors(look)}>@{look.username}</span></p>
        <div className="flex items-center gap-3">{look.colors.map((c, i) => <Swatch key={i} label={`Color ${i + 1}`} value={c} onPick={(next) => set({ colors: look.colors.map((x, n) => (n === i ? next : x)) as OwnerLook["colors"] })} />)}<span className="text-xs text-muted-foreground">Your name, glow and entrance use these</span></div>
        <Switch label="Moving colors on your name" on={look.name} busy={busy} onChange={(name) => set({ name })} />
        <Switch label="Show a tag next to your name" on={!!look.tag} busy={busy} onChange={(on) => { setTag(null); set({ tag: on ? (look.top ? "OWNER" : "CO-OWNER") : null }); }} />
        {look.tag && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = tag?.trim(); if (t) set({ tag: t }); setTag(null); }}><input aria-label="Your tag" maxLength={12} value={tag ?? look.tag} onChange={(e) => setTag(e.target.value)} className="h-11 w-40 rounded-xl border border-border bg-background px-3 text-base" /><button type="submit" disabled={busy || !tag?.trim() || tag.trim() === look.tag} className={pill}>Save tag</button></form>}
        <Switch label="Entrance on your profile" note="Plays when somebody opens it" on={look.profile} busy={busy} onChange={(profile) => set({ profile })} />
      </Part>
      <Part title="Your lives">
        <Switch label="Pin my lives by itself" note="Every live you start goes to the top" on={look.auto_pin} busy={busy} onChange={(auto_pin) => set({ auto_pin })} />
        <Switch label="Entrance when I join a live" note="Everybody in it sees it" on={look.entrance} busy={busy} onChange={(entrance) => set({ entrance })} />
        {look.entrance && <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (called !== null) set({ called: called.trim() || null }); setCalled(null); }}>
          <label htmlFor="entrance-name" className="text-sm font-medium">Name in your entrance</label>
          <div className="flex gap-2"><input id="entrance-name" maxLength={20} placeholder={`@${look.username}`} value={called ?? look.called ?? ""} onChange={(e) => setCalled(e.target.value)} className="h-11 w-48 rounded-xl border border-border bg-background px-3 text-base" /><button type="submit" disabled={busy || called === null || called.trim() === (look.called ?? "")} className={pill}>Save name</button></div>
          <p className="text-xs text-muted-foreground">People see "{(called ?? look.called)?.trim() || `@${look.username}`} is here"</p>
        </form>}
        <Switch label="Moving glow when I talk" on={look.glow} busy={busy} onChange={(glow) => set({ glow })} />
        <button type="button" disabled={trying} onClick={() => setTrying(true)} className={pill}>Try your entrance</button>
        <p className="text-xs text-muted-foreground">You can open any live, go up without asking, and run it like its host. People in it always see that you're there.</p>
      </Part>
      <Part title="Top of the feed">
        {look.post ? <><p className="text-sm">One of your posts is pinned for everyone.</p><button type="button" disabled={busy} onClick={() => set({ post: null })} className={pill}>Unpin it</button></> : <p className="text-sm text-muted-foreground">Tap ••• on one of your posts in the feed, then Pin to top of feed.</p>}
      </Part>
      <Part title="Sign in page dots">
        {!look.top && <p className="text-sm text-muted-foreground">Your colors mix in with {owner ? `@${owner.username}'s` : "the owner's"}.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {look.dots.map((c, i) => <Swatch key={i} label={`Dot color ${i + 1}`} value={c} onPick={(next) => set({ dots: look.dots.map((x, n) => (n === i ? next : x)) })} />)}
          {look.dots.length < 12 && <button type="button" aria-label="Add a color" disabled={busy} onClick={() => set({ dots: [...look.dots, PASTELS[look.dots.length % PASTELS.length]!] })} className="grid size-12 place-items-center rounded-full border-2 border-dashed border-border text-xl">+</button>}
        </div>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || look.dots.length < (look.top ? 2 : 1)} onClick={() => set({ dots: look.dots.slice(0, -1) })} className={pill}>Remove the last one</button>{look.top ? <button type="button" disabled={busy} onClick={() => set({ dots: PASTELS })} className={pill}>Back to pastels</button> : look.dots.length > 0 && <button type="button" disabled={busy} onClick={() => set({ dots: [] })} className={pill}>Take all of mine out</button>}</div>
      </Part>
      <Part title="Message everyone"><AnnouncementForm /></Part>
      <Part title="Lives for the whole app"><LiveStaff userId={userId} /></Part>
    </div>
  );
}
