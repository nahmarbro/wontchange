import { clipEnded } from "@/lib/song-clip";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Music, Plus, Volume2, VolumeX, X } from "lucide-react";
import { VerifiedBadge } from "@/components/ProfileBits";
import { OwnerName } from "@/components/OwnerName";
import { usePileSong } from "@/components/usePileSong";
import { contrast } from "@/lib/readable-colors";
import type { Profile } from "@/lib/profiles";

const hasSong = (m?: Profile) => !!m?.music_path && m.music_status === "approved";

const HEX = /^#[0-9a-f]{6}$/i;
/** Their own accent. Black ones would vanish into the page, so those use the app's pink. */
export function colorOf(m: Pick<Profile, "theme_accent">) {
  return HEX.test(m.theme_accent) && contrast(m.theme_accent, "#0a0a0a") >= 1.6 ? m.theme_accent : "#f43f8e";
}
const ink = (color: string) => (contrast(color, "#000000") >= contrast(color, "#ffffff") ? "#000" : "#fff");

/** The same order for everybody until the day changes, so the pile has somebody different on top tomorrow. */
export function todaysOrder(members: Profile[], day: string) {
  const mix = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
  return members.filter((m) => m.avatar_url).map((m) => [mix(day + m.id), m] as const).sort((a, b) => a[0] - b[0]).map(([, m]) => m);
}

/** Their picture filling the box, or their initial on their color. */
function Face({ member, eager = false }: { member: Profile; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  const color = colorOf(member), name = member.display_name || member.username;
  if (!member.avatar_url || broken) return <span aria-hidden className="grid size-full place-items-center pb-10 font-display text-8xl font-extrabold uppercase" style={{ background: color, color: ink(color) }}>{Array.from(name)[0]}</span>;
  return <img src={member.avatar_url} alt="" draggable={false} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setBroken(true)} className="size-full object-cover" style={{ background: color }} />;
}

const THROW = 90;
type Follow = { ids: Set<string>; toggle: (id: string) => void } | null;

/** A pile of people. Swipe or tap Next to throw the top one, and the next one is underneath. */
export function PeoplePile({ members, follow }: { members: Profile[]; follow: Follow }) {
  const [at, setAt] = useState(0);
  const [drag, setDrag] = useState(0);
  const [gone, setGone] = useState<-1 | 0 | 1>(0);
  const from = useRef<{ x: number; id: number } | null>(null);
  const moved = useRef(false);
  const first = members[at % members.length], after = members[(at + 1) % members.length];
  const song = usePileSong(first && hasSong(first) ? first.username : null, after && hasSong(after) ? after.username : null);
  if (!first) return null;
  const top = first, name = top.display_name || top.username, color = colorOf(top);
  const next = (way: -1 | 1) => {
    if (gone || members.length < 2) return;
    setGone(way);
    // Matches the throw in the styles.
    setTimeout(() => { setAt((n) => n + 1); setGone(0); setDrag(0); }, 260);
  };
  const down = (e: PointerEvent<HTMLElement>) => { if (gone || !e.isPrimary || e.button) return; from.current = { x: e.clientX, id: e.pointerId }; moved.current = false; };
  const move = (e: PointerEvent<HTMLElement>) => {
    if (from.current?.id !== e.pointerId) return;
    const by = e.clientX - from.current.x;
    // Held only once it's really a swipe, so a tap still opens the profile.
    if (!moved.current && Math.abs(by) > 8) { moved.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
    if (moved.current) setDrag(by);
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    if (from.current?.id !== e.pointerId) return;
    from.current = null;
    if (e.type === "pointerup" && Math.abs(drag) > THROW) next(drag > 0 ? 1 : -1); else setDrag(0);
  };
  const following = !!follow?.ids.has(top.id);
  const shift = gone ? gone * 130 : 0;
  const round = "grid size-14 shrink-0 place-items-center rounded-full border border-border bg-card transition-transform active:scale-90";
  return (
    <section ref={song.pile} aria-label="Meet somebody" className="mx-auto mt-8 w-full max-w-[19rem] sm:max-w-sm">
      <audio ref={song.player} loop playsInline preload="auto" onPlay={() => song.setPlaying(true)} onPause={() => song.setPlaying(false)} onTimeUpdate={(e) => { clipEnded(e.currentTarget); }} />
      <div className="wc-pile relative aspect-[4/5]">
        {[2, 1].filter((n) => n < members.length).map((n) => {
          const m = members[(at + n) % members.length]!;
          return <div key={`${at + n}`} aria-hidden data-up={!!gone} className={`wc-pile-under wc-pile-${n} absolute inset-0 overflow-hidden rounded-[2rem]`} style={{ background: colorOf(m) }}><Face member={m} eager /></div>;
        })}
        <article key={at} data-free={!!gone || !drag} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }} className="wc-pile-top absolute inset-0 touch-pan-y select-none overflow-hidden rounded-[2rem]" style={{ "--lean": `${(gone ? gone * 16 : drag / 18).toFixed(2)}deg`, translate: gone ? `${shift}% 0` : `${drag}px 0`, background: color } as CSSProperties}>
          <Link to="/u/$username" params={{ username: top.username }} draggable={false} aria-label={`Open ${name}'s profile`} className="block size-full">
            <Face member={top} eager />
            <span className="wc-people-shade absolute inset-x-0 bottom-0 block p-5 pt-24 text-white">
              <span className="flex items-center gap-2 font-display text-3xl font-extrabold leading-tight"><OwnerName userId={top.id} tag={false} className="truncate py-1">{name}</OwnerName>{top.verified && <VerifiedBadge className="size-6" userId={top.id} />}</span>
              {top.bio.trim() && <span className="mt-1 line-clamp-2 whitespace-pre-line break-words text-sm">{top.bio.trim().replace(/\n{2,}/g, "\n")}</span>}
              {hasSong(top) && top.music_title.trim().length > 1 && <span className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold" style={{ background: color, color: ink(color) }}><Music aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{top.music_title}</span></span>}
            </span>
          </Link>
          {song.url && <button type="button" data-pile-sound aria-label={song.playing ? `Turn off ${name}'s song` : `Play ${name}'s song`} onPointerDown={(e) => { e.stopPropagation(); moved.current = false; }} onClick={song.toggle} className="absolute right-3 top-3 grid size-12 place-items-center rounded-full bg-black/75 text-white transition-transform active:scale-90">{song.playing ? <Volume2 aria-hidden className="size-5" /> : <VolumeX aria-hidden className="size-5" />}</button>}
        </article>
      </div>
      <div className="mt-5 flex items-center justify-center gap-3">
        <button type="button" aria-label="Next person" disabled={members.length < 2} onClick={() => next(-1)} className={round}><X aria-hidden className="size-6" /></button>
        {follow && <button type="button" aria-pressed={following} aria-label={`${following ? "Unfollow" : "Follow"} ${name}`} onClick={() => follow.toggle(top.id)} className="inline-flex h-14 min-w-36 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-bold transition-transform active:scale-95" style={following ? { background: "#fff", color: "#000" } : { background: color, color: ink(color) }}>{following ? <Check aria-hidden className="size-5" /> : <Plus aria-hidden className="size-5" />}{following ? "Following" : "Follow"}</button>}
        <Link to="/u/$username" params={{ username: top.username }} aria-label={`See ${name}'s profile`} className={round}><ArrowRight aria-hidden className="size-6" /></Link>
      </div>
    </section>
  );
}

/** Everybody, picture first. Whoever is live comes with a badge that opens their live. */
export function PeopleGrid({ members, live, follow, me }: { members: Profile[]; /** Live ids by username. */ live: Record<string, string>; follow: Follow; me?: string }) {
  return (
    <ul className="wc-profile-swap mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {members.map((m, i) => {
        const name = m.display_name || m.username, color = colorOf(m), on = !!follow?.ids.has(m.id), room = live[m.username];
        return (
          <li key={m.id} className="wc-person relative aspect-[4/5] overflow-hidden rounded-3xl" style={{ "--mine": color } as CSSProperties}>
            <Link to="/u/$username" params={{ username: m.username }} className="block size-full">
              <Face member={m} eager={i < 4} />
              <span className="wc-people-shade absolute inset-x-0 bottom-0 block p-3 pt-14 text-white">
                <span className="flex items-center gap-1.5 text-[15px] font-bold leading-tight"><OwnerName userId={m.id} tag={false} className="truncate py-0.5">{name}</OwnerName>{m.verified && <VerifiedBadge userId={m.id} />}</span>
                {name !== m.username && <span className="block truncate text-xs">@{m.username}</span>}
              </span>
            </Link>
            {room && <Link to="/live/$id" params={{ id: room }} aria-label={`Watch ${name} live`} className="absolute left-2 top-2 inline-flex min-h-9 items-center rounded-full bg-red-600 px-3 text-xs font-bold text-white">LIVE</Link>}
            {follow && m.id !== me && <button type="button" aria-pressed={on} aria-label={`${on ? "Unfollow" : "Follow"} ${name}`} onClick={() => follow.toggle(m.id)} className={`absolute right-2 top-2 grid size-11 place-items-center rounded-full transition-transform active:scale-90 ${on ? "bg-white text-black" : "bg-black/75 text-white"}`}>{on ? <Check aria-hidden className="size-5" /> : <Plus aria-hidden className="size-5" />}</button>}
          </li>
        );
      })}
    </ul>
  );
}
