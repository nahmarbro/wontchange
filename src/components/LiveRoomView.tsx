import { appLoud, usingAppVoice, watchAppTalking } from "@/lib/app-voice";
import { canPhoneShare, phoneSendsSound } from "@/lib/native";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from "react";
import { ChevronDown, Eye, Flag, Heart, Maximize2, Mic, MicOff, Minimize2, MonitorUp, Music2, Pin, Radio, RefreshCw, Settings, Trophy, UserPlus, Users, Video, VideoOff, Volume2, VolumeX, X } from "lucide-react";
import { CameraSettings, VoiceSettings } from "@/components/DeviceSettings";
import { CustomSoundSettings, useMySounds } from "@/components/CustomSounds";
import { Entrance } from "@/components/Entrance";
import { OwnerName } from "@/components/OwnerName";
import { ownerColors, useLooks } from "@/lib/owner";
import { useAnyLook } from "@/lib/tags";
import { Curtains } from "@/components/Curtains";
import { sharesComputerSound } from "@/lib/screen-share";
import { GlowSettings, useGlowPick } from "@/components/GlowSettings";
import { HereNow, JoinedBar, useHere, useJustJoined } from "@/components/LiveHere";
import { LiveLights } from "@/components/Christmas";
import { ProfileAvatar } from "@/components/ProfileBits";
import { bubbleShape, lookFor } from "@/lib/looks";
import { GameCard, HypeMeter, StartGames, StreakTag, Streaks, type PartyHandle } from "@/components/Party";
import { RadioPanel, RadioTile, type RadioHandle } from "@/components/Radio";
import { keyName, onComputer, setLivePrefs, typing, useLivePrefs } from "@/lib/live-prefs";
import { SOUNDS, type Playable } from "@/lib/live-sounds";
import { watchTalking } from "@/lib/talking";
import { fitScore, GAMES, type Game } from "@/lib/live-games";
import { PANEL, REPORT_REASONS, type LiveFound, type LivePerson, type LiveState, type LiveVote } from "@/lib/live";

export type VoteAsk = { kind: "fit" } | { kind: "game"; game: Game; n: number } | { kind: "poll"; question: string; options: string[] };
export type LiveActions = {
  startVote(ask: VoteAsk): void; vote(id: string, choice: number): void; endVote(id: string): void; pin(chatId: string | null): void; slow(seconds: number): void; movieNight(on: boolean): void;
  leave(): void; end(): void; minimize(): void; expand(): void; stepUp(cameraOff: boolean): void; ask(cameraOff: boolean): void; stopAsking(): void; stepOff(): void;
  answer(userId: string, yes: boolean): void; mute(userId: string, on: boolean): void; takeOff(userId: string): void; remove(userId: string, block: boolean): void;
  here(): Promise<LiveFound[]>; find(text: string): Promise<LiveFound[]>; invite(userId: string): Promise<boolean>; answerInvite(userId: string, yes: boolean): void;
  helper(userId: string, on: boolean): void; share(userId: string, muted: boolean, off: boolean): void; options(next: LiveState["allow"]): void;
  playSound(id: Playable): void; stopSound(): void; allowSounds(on: boolean): void;
  setQuiet(on: boolean): void; setCamera(on: boolean): void; setSharing(on: boolean, movie?: boolean, tab?: boolean): void; /** Takes the live's voices out of a headset's shared sound. */ setCleaning(on: boolean): void; setShareSound(on: boolean): void; flip(): void; heart(): void; say(body: string): Promise<boolean>; report(reason: string): void;
};
const round = "grid size-12 shrink-0 place-items-center rounded-full bg-white/12 text-white disabled:opacity-40";
const small = "grid size-11 shrink-0 place-items-center rounded-full";
const pill = "rounded-full px-4 py-2.5 text-xs font-bold disabled:opacity-40";

/** Starts again after something else in the app paused it. Waits a moment each time, and gives up once the stream has ended. */
export function keepPlaying(node: HTMLMediaElement, stream: MediaStream | null, play: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const again = () => { clearTimeout(timer); timer = setTimeout(() => { if (stream?.active) play(); }, 400); };
  node.addEventListener("pause", again);
  return () => { clearTimeout(timer); node.removeEventListener("pause", again); };
}

/** Plays one sound track, and starts it again when you come back to the page. */
export function useSound(stream: MediaStream | null, person: string, onBlocked: (sound: HTMLAudioElement) => void) {
  const ref = useRef<HTMLAudioElement>(null);
  // Goes by the sound itself: a new picture from the same person doesn't touch their voice.
  const same = stream?.getAudioTracks()[0] ?? stream;
  const { speaker, speakerVolume, people } = useLivePrefs(), loud = (speakerVolume * (people[person] ?? 100)) / 10_000;
  useEffect(() => { if (ref.current) ref.current.volume = loud; }, [loud]);
  // Headphones that were unplugged can't be chosen. The usual ones keep playing.
  useEffect(() => { const node = ref.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null; void node?.setSinkId?.(speaker).catch(() => node.setSinkId?.("").catch(() => undefined)); }, [speaker]);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.srcObject = stream ? new MediaStream(stream.getAudioTracks()) : null;
    const play = () => { if (stream && document.visibilityState === "visible" && node.paused) void node.play()?.catch((e: unknown) => { if (e instanceof DOMException && e.name === "NotAllowedError") onBlocked(node); }); };
    play();
    document.addEventListener("visibilitychange", play);
    // Songs elsewhere in the app pause everything else when they start.
    const stop = keepPlaying(node, stream, play);
    return () => { document.removeEventListener("visibilitychange", play); stop(); };
  }, [same, onBlocked]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

function Tile({ mini, lit, tight, royal, focused, aside, onFocus, glow, voicesOff, onVoicesOff, person: p, avatar, stream, screenSound, shareSound, onShareSound, own, mirror, quiet, off, shareAllowed, place, onBlocked }: { mini: boolean; /** The screen everybody's watching. It stays bright when the lights go down. */ lit: boolean; tight: boolean; /** The owner's glow moves through these colors. */ royal?: CSSProperties; /** Picked to be the big one. */ focused: boolean; /** Small, because somebody else was picked. */ aside: boolean; onFocus?: () => void; glow: string | undefined; voicesOff: boolean; onVoicesOff: (off: boolean) => void; person: LivePerson; avatar: string | null; stream: MediaStream | null; screenSound: MediaStream | null; shareSound: "on" | "muted" | "none"; onShareSound: (on: boolean) => void; own: boolean; mirror: boolean; quiet: boolean; off: boolean; shareAllowed: boolean; place: string; onBlocked: (sound: HTMLAudioElement) => void }) {
  const video = useRef<HTMLVideoElement>(null), tile = useRef<HTMLDivElement>(null);
  // Sound plays on its own, not inside the video: phones pause videos when you leave the app, but let sound carry on.
  const sound = useSound(own ? null : stream, p.user_id, onBlocked), screen = useSound(own ? null : screenSound, p.user_id, onBlocked);
  const [hushed, setHushed] = useState(false);
  const [big, setBig] = useState(false);
  /** The phone won't start this picture by itself (a hot phone or Low Power Mode does that). Any tap on the page is enough for it. */
  const [waiting, setWaiting] = useState(false);
  const view = stream?.getVideoTracks()[0] ?? stream;
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    node.srcObject = stream;
    if (!stream) return;
    const play = () => { if (document.visibilityState === "visible") void node.play()?.then(() => setWaiting(false), (e: unknown) => { if (e instanceof DOMException && e.name === "NotAllowedError") setWaiting(true); }); };
    play();
    const tapped = () => { if (node.paused) play(); };
    // Whatever the reason, and even when the phone never says no: keep trying a stopped picture, and ask for a tap if that doesn't do it.
    let stopped = 0;
    const watching = setInterval(() => {
      if (document.visibilityState !== "visible" || !stream.getVideoTracks().length || !node.paused) { stopped = 0; if (!node.paused) setWaiting(false); return; }
      play();
      if (++stopped >= 2) setWaiting(true);
    }, 2000);
    window.addEventListener("click", tapped, true); window.addEventListener("touchend", tapped, true);
    // Phones pause the picture when you leave the app, and nothing starts it again by itself: you'd come back to black.
    let looking: ReturnType<typeof setTimeout> | undefined;
    const back = () => {
      clearTimeout(looking); play();
      // Still nothing to show: hand the stream over again. With a picture there, leave it, because a still screen may not send another soon.
      if (document.visibilityState === "visible") looking = setTimeout(() => { if (stream.active && node.readyState < 2) { node.srcObject = null; node.srcObject = stream; play(); } }, 1200);
    };
    document.addEventListener("visibilitychange", back);
    const stop = keepPlaying(node, stream, play);
    return () => { clearTimeout(looking); clearInterval(watching); setWaiting(false); document.removeEventListener("visibilitychange", back); window.removeEventListener("click", tapped, true); window.removeEventListener("touchend", tapped, true); stop(); };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const silent = p.muted || quiet, showing = !!stream && !off && !(p.screen && (p.share_off || !shareAllowed));
  // The glow around them follows their voice.
  useEffect(() => {
    if (!stream || silent) return;
    const glowing = (level: number) => tile.current?.style.setProperty("--talk", String(level));
    return usingAppVoice() ? watchAppTalking(own ? "me" : p.id, glowing) : watchTalking(stream, glowing);
  }, [stream, silent, own, p.id]);
  const { speakerVolume, people: each } = useLivePrefs(), loud = (speakerVolume * (each[p.user_id] ?? 100)) / 10_000;
  // A shared screen can fill the whole window: real full screen where the browser has it, and a full-size view where it doesn't (iPhones).
  const shared = p.screen && showing, full = big && shared && !mini;
  const grow = (on: boolean) => {
    setBig(on);
    if (on) void tile.current?.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  useEffect(() => { if (!shared || mini) { setBig(false); if (tile.current && document.fullscreenElement === tile.current) void document.exitFullscreen().catch(() => undefined); } }, [shared, mini]);
  useEffect(() => {
    if (!full) return;
    const left = () => { if (!document.fullscreenElement) setBig(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(false); };
    document.addEventListener("fullscreenchange", left); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("fullscreenchange", left); document.removeEventListener("keydown", key); };
  }, [full]);
  // When the app plays the sound, it needs to know who is muted and how loud everyone is.
  const voiceLoud = p.muted || voicesOff ? 0 : loud, screenLoud = hushed || p.share_muted || !shared ? 0 : loud;
  useEffect(() => { if (!own) appLoud(p.id, "audio", voiceLoud); }, [own, p.id, voiceLoud]);
  useEffect(() => { if (!own) appLoud(p.id, "screen", screenLoud); }, [own, p.id, screenLoud]);
  const heard = own ? shareSound === "on" : !hushed && !p.share_muted;
  const corner = "grid size-11 place-items-center rounded-full bg-black/60 text-white disabled:opacity-50";
  return (
    <div ref={tile} data-lit={lit || undefined} style={{ ...(royal ?? { "--glow": glow }) } as CSSProperties} className={`wc-live-tile ${royal ? "wc-owner-glow" : ""} min-h-0 min-w-0 ${full ? "fixed inset-0 z-40 bg-black" : `relative ${tight ? "rounded-xl" : "rounded-3xl"} ${place}`}`}>
      <div className={`absolute inset-0 overflow-hidden ${full ? "" : tight ? "rounded-xl" : "rounded-3xl"} bg-neutral-900`} onDoubleClick={shared ? () => grow(!big) : undefined}>
        {!showing && avatar && <img src={avatar} alt="" className="absolute inset-0 size-full scale-125 object-cover opacity-35 blur-2xl" />}
        <video ref={video} {...(showing ? { "data-live-video": "" } : {})} playsInline autoPlay muted className={`absolute inset-0 size-full ${p.screen || focused ? "bg-black object-contain" : "object-cover"} ${showing ? "" : "opacity-0"} ${mirror ? "-scale-x-100" : ""}`} />
        {!own && <audio ref={sound} data-voice autoPlay muted={p.muted || voicesOff} />}
        {!own && <audio ref={screen} data-screen-sound autoPlay muted={hushed || p.share_muted || !shared} />}
        {onFocus && !full && <button type="button" aria-pressed={focused} aria-label={focused ? "Back to everyone" : `Make @${p.username} big`} onClick={onFocus} className="absolute inset-0 z-[5] rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white" />}
        {shared && !mini && !aside && (
          <div className={`absolute right-2 z-10 flex gap-2 ${full ? "top-[max(0.5rem,env(safe-area-inset-top))]" : "top-2"}`}>
            <button type="button" aria-pressed={voicesOff} onClick={() => onVoicesOff(!voicesOff)} className={`flex h-11 items-center gap-2 rounded-full px-4 text-xs font-bold ${voicesOff ? "bg-white text-black" : "bg-black/60 text-white"}`}>{voicesOff ? "Unmute voices" : "Mute voices"}</button>
            {(!own || shareSound !== "none") && <button type="button" aria-pressed={!heard} disabled={p.share_muted} aria-label={p.share_muted ? "The host muted this screen" : heard ? (own ? "Mute your screen's sound for everyone" : "Mute this screen for you") : own ? "Unmute your screen's sound" : "Unmute this screen"} onClick={() => (own ? onShareSound(!heard) : setHushed(!hushed))} className={corner}>{heard && !p.share_muted ? <Volume2 aria-hidden className="size-5" /> : <VolumeX aria-hidden className="size-5" />}</button>}
            <button type="button" aria-label={full ? "Leave full screen" : "Full screen"} onClick={() => grow(!big)} className={corner}>{full ? <Minimize2 aria-hidden className="size-5" /> : <Maximize2 aria-hidden className="size-5" />}</button>
          </div>
        )}
        {showing && waiting && <p role="status" className="pointer-events-none absolute inset-0 grid place-content-center bg-neutral-900 p-2 text-center text-xs font-bold text-white">Tap to see @{p.username}</p>}
        {!showing && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 text-white">
            <div className="wc-live-talk relative rounded-full"><ProfileAvatar src={avatar} name={p.username} className={`relative border-2 border-white/80 ${tight && !(p.screen && !mini) ? "size-10 text-base sm:size-14" : "size-20 text-2xl sm:size-28"}`} /></div>
            {!stream && !tight && <p className="text-xs text-white/75">{own ? "Starting…" : "Connecting…"}</p>}
          </div>
        )}
        <p className={`absolute flex items-center gap-1 rounded-full bg-black/55 text-[11px] font-bold text-white ${tight ? "bottom-1 left-1 max-w-[calc(100%-0.5rem)] px-2 py-0.5" : "bottom-2 left-2 max-w-[calc(100%-1rem)] px-2.5 py-1"}`}>{silent && <MicOff aria-label="Muted" className="size-3 shrink-0" />}{p.screen && <MonitorUp aria-label="Sharing their screen" className="size-3 shrink-0" />}<OwnerName userId={p.user_id} tag={!tight}>{p.username}</OwnerName></p>
      </div>
    </div>
  );
}

/** The lights go down after a few still seconds. Touching anything, moving the mouse or typing brings them back up. */
function useLightsDown(on: boolean) {
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const up = () => { setDown(false); clearTimeout(timer); timer = setTimeout(() => setDown(true), 4000); };
    const moves = ["pointermove", "pointerdown", "wheel", "keydown", "focusin"] as const;
    up();
    moves.forEach((m) => window.addEventListener(m, up, { passive: true }));
    return () => { clearTimeout(timer); moves.forEach((m) => window.removeEventListener(m, up)); setDown(false); };
  }, [on]);
  return on && down;
}

function Floating({ total }: { total: number }) {
  const last = useRef(total);
  const [shown, setShown] = useState<{ id: number; left: number; delay: number }[]>([]);
  const next = useRef(0);
  useEffect(() => {
    const fresh = Math.min(Math.max(total - last.current, 0), 12);
    last.current = total;
    if (!fresh) return;
    const added = Array.from({ length: fresh }, () => ({ id: next.current++, left: Math.random() * 44, delay: Math.random() * 900 }));
    setShown((all) => [...all, ...added].slice(-30));
    const timer = setTimeout(() => setShown((all) => all.filter((h) => !added.includes(h))), 3200);
    return () => clearTimeout(timer);
  }, [total]);
  return <div aria-hidden="true" className="pointer-events-none absolute bottom-20 right-3 z-10 h-64 w-16">{shown.map((h) => <Heart key={h.id} fill="currentColor" className="wc-live-heart absolute bottom-0 size-6 text-[#ff3b5c]" style={{ left: h.left, animationDelay: `${h.delay}ms` }} />)}</div>;
}

function Toggle({ label, note, on, disabled, onChange }: { label: string; note?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-2 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{note && <span className="block text-xs text-white/70">{note}</span>}</span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-white" : "bg-white/20"}`}><span className={`absolute top-1 size-5 rounded-full transition-[left] ${on ? "left-6 bg-black" : "left-1 bg-white"}`} /></span>
    </button>
  );
}

function VoteCard({ vote: v, userId, host, busy, act }: { vote: LiveVote; userId: string; host: boolean; busy: boolean; act: LiveActions }) {
  const total = v.counts.reduce((a, b) => a + b, 0), fit = v.kind === "fit", own = v.by === userId;
  const score = fit && !v.open ? fitScore(v.counts) : null;
  // Results show once you've voted, or when it's over.
  const show = v.mine !== null || !v.open || (fit && own) || host;
  return (
    <section aria-label={fit ? "Fit check" : "Poll"} className="mx-3 mt-3 grid gap-2 rounded-3xl bg-white/12 p-3">
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 text-sm font-bold">{fit ? `Fit check: @${v.username}` : v.question}</h2>
        <span className="shrink-0 text-xs text-white/75">{v.open ? `${v.seconds > 60 ? `${Math.ceil(v.seconds / 60)} min` : `${v.seconds}s`} left` : `${total} ${total === 1 ? "vote" : "votes"}`}</span>
      </div>
      {fit && !v.open ? <p role="status" className="wc-live-score py-1 text-center font-display text-4xl font-extrabold">{score ? `${score}/10` : "No votes yet"}</p> : (
        <div className={`grid gap-2 ${fit ? "grid-cols-3" : v.options.length === 2 ? "grid-cols-2" : ""}`}>
          {v.options.map((o, i) => {
            const share = total ? Math.round((v.counts[i]! / total) * 100) : 0;
            return <button key={i} type="button" aria-pressed={v.mine === i} disabled={busy || !v.open || (fit && own)} onClick={() => act.vote(v.id, i)} className={`relative min-h-11 overflow-hidden rounded-2xl bg-black/35 px-3 py-2 text-left text-xs font-bold ${v.mine === i ? "ring-2 ring-white" : ""}`}>
              {show && <span aria-hidden className="absolute inset-y-0 left-0 bg-white/20 transition-[width]" style={{ width: `${share}%` }} />}
              <span className="relative flex justify-between gap-2"><span className="min-w-0 break-words">{o}</span>{show && <span>{share}%</span>}</span>
            </button>;
          })}
        </div>
      )}
      {v.open && (host || own) && <button type="button" disabled={busy} onClick={() => act.endVote(v.id)} className="justify-self-start text-xs text-white/75 underline">{fit ? "Show the score now" : "End this vote"}</button>}
    </section>
  );
}

/** Anyone in the live can invite anyone up on the panel. */
function Invite({ friendsOnly, act, resolveAvatar, here }: { here: ReactNode; friendsOnly: boolean; act: LiveActions; resolveAvatar: (path: string | null) => string | null }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<LiveFound[] | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const find = useRef(act.find);
  find.current = act.find;
  useEffect(() => {
    let on = true;
    const timer = setTimeout(() => find.current(text).then((f) => { if (on) setFound(f); }, () => { if (on) setFound([]); }), text ? 300 : 0);
    return () => { on = false; clearTimeout(timer); };
  }, [text]);
  return <>
    <h2 className="text-lg font-bold">Invite people up</h2>
    <p className="text-white/75">They can go up on the panel without asking. Up to {PANEL} people fit.</p>
    {here}
    <input aria-label="Find someone by username" maxLength={25} placeholder="Search a username" autoCapitalize="none" value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl bg-white/12 px-3 py-2.5 text-base placeholder:text-white/60" />
    {friendsOnly && <p className="text-xs text-white/75">This is a friends live, so the host decides on anyone who isn't their friend.</p>}
    <ul className="grid gap-1">{found?.map((p) => { const done = p.invited || sent.includes(p.id); return <li key={p.id} className="flex items-center gap-2 py-1.5"><ProfileAvatar src={resolveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="min-w-0 flex-1 truncate">@{p.username}</span><button type="button" disabled={done} onClick={() => { setSent((all) => [...all, p.id]); void act.invite(p.id).then((ok) => { if (!ok) setSent((all) => all.filter((x) => x !== p.id)); }); }} className={`${pill} ${done ? "bg-white/15" : "bg-white text-black"}`}>{done ? "Invited" : "Invite"}</button></li>; })}</ul>
    {found?.length === 0 && <p className="text-white/75">{text ? "Nobody found." : "Search a username to invite someone."}</p>}
  </>;
}

/** Start a fit check, a quick game, or your own poll. */
function Play({ games, host, onStage, on, busy, act, close }: { games: ReactNode; host: boolean; onStage: boolean; on: boolean; busy: boolean; act: LiveActions; close: () => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const go = (ask: VoteAsk) => { act.startVote(ask); close(); };
  const play = (game: Game) => go({ kind: "game", game, n: Math.floor(Math.random() * GAMES[game].length) });
  const filled = options.map((o) => o.trim()).filter(Boolean), field = "w-full rounded-xl bg-white/12 px-3 py-2.5 text-base placeholder:text-white/60";
  return <>
    <h2 className="text-lg font-bold">Play</h2>
    {games}
    {on && <p className="text-white/75">A vote is on right now. Finish it to start another.</p>}
    <div className="grid gap-2">
      {onStage && <button type="button" disabled={busy || on} onClick={() => go({ kind: "fit" })} className="rounded-2xl bg-white/10 px-4 py-3 text-left disabled:opacity-40"><strong>Fit check</strong><span className="block text-xs text-white/75">Everyone rates your outfit for 60 seconds</span></button>}
      {host && <button type="button" disabled={busy || on} onClick={() => play("this-or-that")} className="rounded-2xl bg-white/10 px-4 py-3 text-left disabled:opacity-40"><strong>This or that</strong><span className="block text-xs text-white/75">A random quick one</span></button>}
      {host && <button type="button" disabled={busy || on} onClick={() => play("would-you-rather")} className="rounded-2xl bg-white/10 px-4 py-3 text-left disabled:opacity-40"><strong>Would you rather</strong><span className="block text-xs text-white/75">A random question to argue about</span></button>}
    </div>
    {host && <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (question.trim() && filled.length > 1) go({ kind: "poll", question: question.trim(), options: filled }); }}>
      <h3 className="text-xs font-bold text-white/60">Ask your own</h3>
      <input aria-label="Poll question" maxLength={100} placeholder="Your question" value={question} onChange={(e) => setQuestion(e.target.value)} className={field} />
      {options.map((o, i) => <input key={i} aria-label={`Answer ${i + 1}`} maxLength={40} placeholder={`Answer ${i + 1}`} value={o} onChange={(e) => setOptions(options.map((x, n) => (n === i ? e.target.value : x)))} className={field} />)}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || on || !question.trim() || filled.length < 2} className={`${pill} bg-white text-black`}>Start poll</button>
        {options.length < 4 && <button type="button" onClick={() => setOptions([...options, ""])} className={`${pill} bg-white/15`}>Add an answer</button>}
      </div>
    </form>}
  </>;
}

/** Sounds for everybody in the live, sent along with your voice. */
function Soundboard({ allowed, muted, onAdd, act }: { onAdd: () => void; allowed: boolean; muted: boolean; act: LiveActions }) {
  const { soundVolume } = useLivePrefs(), computer = onComputer();
  const own = useMySounds().data;
  const [wait, setWait] = useState(false), play = useRef<(id: Playable) => void>(() => undefined);
  // A short rest between sounds, so nobody can hammer it.
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(false), 1200); return () => clearTimeout(t); }, [wait]);
  play.current = (id) => { if (!allowed || wait) return; setWait(true); act.playSound(id); };
  useEffect(() => {
    if (!computer) return;
    const key = (e: KeyboardEvent) => { const s = SOUNDS[Number(e.key) - 1]; if (s && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target)) play.current(s.id); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [computer]);
  return <>
    <h2 className="text-lg font-bold">Soundboard</h2>
    {!allowed && <p className="text-white/75">{muted ? "The host muted you, so sounds are off too." : "The host turned the soundboard off."}</p>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{SOUNDS.map((s, i) => <button key={s.id} type="button" disabled={!allowed || wait} onClick={() => play.current(s.id)} className="flex min-h-20 flex-col justify-between rounded-2xl p-3 text-left font-bold text-black active:scale-95 disabled:opacity-50" style={{ background: s.color }}>{computer && <kbd aria-hidden className="font-sans text-xs opacity-75">{i + 1}</kbd>}<span className="mt-auto">{s.name}</span></button>)}</div>
    {own && <><h3 className="font-bold">Your sounds</h3>
      {!own.verified ? <p className="text-white/75">Your own sounds are for verified members.</p> : <>
        {own.sounds.some((s) => !s.waiting && s.url) ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{own.sounds.filter((s) => !s.waiting && s.url).map((s) => <button key={s.id} type="button" disabled={!allowed || wait} onClick={() => play.current({ id: s.id, url: s.url! })} className="min-h-16 break-words rounded-2xl bg-white/15 p-3 text-left font-bold active:scale-95 disabled:opacity-50">{s.name}</button>)}</div> : <p className="text-white/75">None yet.</p>}
        <button type="button" onClick={onAdd} className={`${pill} w-fit bg-white/15`}>Add or delete sounds</button></>}
    </>}
    <label className="grid grid-cols-[1fr_auto] gap-x-3"><span>Soundboard volume</span><span className="tabular-nums text-white/75">{soundVolume}%</span><input type="range" min={0} max={100} value={soundVolume} onChange={(e) => setLivePrefs({ soundVolume: Number(e.target.value) })} className="col-span-2 h-8 w-full accent-white" /></label>
    <button type="button" onClick={act.stopSound} className={`${pill} w-fit bg-white/15`}>Stop the sound</button>
  </>;
}

const spans = ["", "col-span-6", "col-span-3", "col-span-2"];
/** Where each person goes. A shared screen takes the whole top, with everybody else in rows under it. */
function layout(stage: LivePerson[], shown: LivePerson | undefined) {
  const n = stage.length;
  if (shown && n > 4) return { grid: "grid-cols-6 grid-rows-[minmax(0,1fr)] auto-rows-[3.5rem] sm:grid-cols-9 sm:auto-rows-[5.5rem]", place: (p: LivePerson) => (p.id === shown.id ? "order-first col-span-full" : "") };
  if (shown) return { grid: n > 1 ? "grid-cols-6 grid-rows-[minmax(0,1fr)_7.5rem]" : "", place: (p: LivePerson) => (p.id === shown.id ? (n > 1 ? "order-first col-span-6" : "") : spans[n - 1]!) };
  if (n > 4) return { grid: `auto-rows-fr ${n > 16 ? "grid-cols-4 sm:grid-cols-7" : n > 12 ? "grid-cols-4 sm:grid-cols-6" : n > 9 ? "grid-cols-3 sm:grid-cols-4" : n > 6 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3"}`, place: () => "" };
  if (n === 3) return { grid: "grid-cols-2 grid-rows-2", place: (_: LivePerson, i: number) => (i === 0 ? "col-span-2" : "") };
  return { grid: n === 2 ? "grid-cols-2" : n === 4 ? "grid-cols-2 grid-rows-2" : "", place: () => "" };
}
/** The small window shows the first few. Everyone else is hidden but still heard. */
function miniLayout(stage: LivePerson[], shown: LivePerson | undefined) {
  const seen = stage.filter((p) => p.id !== shown?.id).slice(0, shown ? 2 : 4);
  return { grid: stage.length > 1 ? "grid-cols-2" : "", place: (p: LivePerson, i: number) => (p.id === shown?.id || (!shown && stage.length === 3 && i === 0) ? "order-first col-span-2" : seen.includes(p) ? "" : "hidden") };
}

/** Sharers can't hear their own screen, so say so when no sound is going out. */
const noSound = (movie: boolean) => (movie && !/Firefox|^((?!Chrom).)*Safari/.test(navigator.userAgent) ? sharesComputerSound() ? "Movie mode has no sound yet. Share again, pick what's playing, and turn on the sound switch in that same box." : "Movie mode has no sound yet. Share again, pick the tab that's playing, and turn on \"Also share tab audio\"." : /Firefox|^((?!Chrom).)*Safari/.test(navigator.userAgent) ? "Your screen has no sound. This browser can't share it, so use Chrome or Edge." : "Your screen has no sound. To add it, share again, pick a tab, and turn on \"Also share tab audio\".");

/** The small window can be dragged to any corner. */
function useCorner() {
  const box = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null), dragged = useRef(false);
  const [corner, setCorner] = useState({ top: false, left: false });
  const [pull, setPull] = useState<{ x: number; y: number } | null>(null);
  const drop = () => {
    const r = box.current?.getBoundingClientRect();
    if (from.current && dragged.current && r) setCorner({ top: r.top + r.height / 2 < innerHeight / 2, left: r.left + r.width / 2 < innerWidth / 2 });
    from.current = null; setPull(null);
  };
  return {
    box, dragged,
    style: { [corner.top ? "top" : "bottom"]: `max(0.75rem, env(safe-area-inset-${corner.top ? "top" : "bottom"}))`, [corner.left ? "left" : "right"]: "0.75rem", ...(pull ? { transform: `translate(${pull.x}px, ${pull.y}px)` } : {}) },
    handle: {
      onPointerDown: (e: PointerEvent) => { if (!e.isPrimary) return; from.current = { x: e.clientX, y: e.clientY }; dragged.current = false; e.currentTarget.setPointerCapture?.(e.pointerId); },
      onPointerMove: (e: PointerEvent) => { if (!from.current) return; const x = e.clientX - from.current.x, y = e.clientY - from.current.y; if (dragged.current || Math.hypot(x, y) > 8) { dragged.current = true; setPull({ x, y }); } },
      onPointerUp: drop, onPointerCancel: drop,
    },
  };
}

export function LiveRoomView({ mini = false, state, userId, streams, sounds, shareSound, mine, quiet, camOff, backCam, sharing, movie = false, movieBy = null, cleaning = null, canShare, homeScreenApp, trouble, busy, stageRef, act, resolveAvatar, radio = null, party = null }: {
  /** The games. Missing until they've been checked. */ party?: PartyHandle | null;
  /** Missing until the radio has been checked, and whenever it isn't available. */ radio?: RadioHandle | null; mini?: boolean; movie?: boolean; /** Who is showing a movie, for the people watching it. */ movieBy?: string | null; /** Null when the echo remover isn't in use. */ cleaning?: boolean | null; state: LiveState; userId: string; streams: Record<string, MediaStream>; sounds: Record<string, MediaStream>; shareSound: "on" | "muted" | "none"; mine: MediaStream | null; quiet: boolean; camOff: boolean; backCam: boolean; sharing: boolean; canShare: boolean; homeScreenApp: boolean; trouble: string | null; busy: boolean;
  stageRef: RefObject<HTMLDivElement | null>; act: LiveActions; resolveAvatar: (path: string | null) => string | null;
}) {
  const { me, stage, voice, allow, extras } = state;
  // Helpers can mute and remove people, but only the host lets people in or ends the live.
  // The owner runs every live, the same as its host.
  const lead = me.host || !!me.owner;
  const runs = lead || !!me.helper;
  const helps = (id: string) => !!state.people?.find((p) => p.user_id === id)?.helper;
  const [panel, setPanel] = useState<"people" | "report" | "leave" | "settings" | "play" | "invite" | "sounds" | "share" | "radio" | "streaks" | null>(null);
  const [page, setPage] = useState<"live" | "voice" | "camera" | "sounds">("live");
  const { mirror, pushToTalk, talkKey } = useLivePrefs();
  const corner = useCorner();
  // Their entrance plays for everybody the moment they come in, but not for people who find them already here.
  // For members with a tag it's when they go up. The host doesn't get one in their own live.
  const looks = useLooks(), lookOf = useAnyLook(), bosses = extras.bosses ?? [], comers = [...new Set([...bosses.map((b) => b.id), ...stage.map((p) => p.user_id).filter((id) => id !== state.host.id)])], here = comers.join();
  const [arrivals, setArrivals] = useState<string[]>([]), seen = useRef(comers.filter((id) => id !== userId));
  useEffect(() => { const now = here ? here.split(",") : [], fresh = now.filter((id) => !seen.current.includes(id)); seen.current = now; if (fresh.length) setArrivals((all) => [...all, ...fresh]); }, [here]);
  const arrived = arrivals.map(lookOf).find((l) => l?.entrance);
  const glowOf = (id: string) => { const l = lookOf(id); return l?.glow ? ownerColors(l) : undefined; };
  // Your own pick shows at once, without waiting for the next check-in.
  const picked = useGlowPick();
  const [hideChat, setHideChat] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [silenced, setSilenced] = useState<HTMLAudioElement[]>([]);
  const [blocked] = useState(() => (sound: HTMLAudioElement) => setSilenced((all) => (all.includes(sound) ? all : [...all, sound])));
  const chat = useRef<HTMLUListElement>(null);
  const invites = lead ? extras.invites ?? [] : [];
  const crowd = useHere(act, state.watching, !mini);
  const joined = useJustJoined(crowd.here);
  const asking = (state.asking?.length ?? 0) + invites.length;
  const lastMessage = state.chat[state.chat.length - 1]?.id;
  useEffect(() => { const list = chat.current; if (list) list.scrollTop = list.scrollHeight; }, [lastMessage, hideChat]);
  const others = (state.people ?? []).filter((p) => p.user_id !== userId && p.user_id !== state.host.id && !stage.some((s) => s.user_id === p.user_id));
  const mayShare = (p: LivePerson) => allow.share || p.user_id === state.host.id;
  // Your own screen shows at once, without waiting for the next check-in.
  const people = stage.map((p) => (p.user_id === userId ? { ...p, screen: sharing } : p));
  const sharer = people.find((p) => p.screen && !p.share_off && mayShare(p));
  // Watching something together: hear the screen without everybody talking over it. Only for you, and only while it lasts.
  const [voicesOff, setVoicesOff] = useState(false), shownNow = !!sharer;
  useEffect(() => { if (!shownNow) setVoicesOff(false); }, [shownNow]);
  // Tap somebody to make them the big one, and again to go back. Only you see it that way.
  const [focus, setFocus] = useState<string | null>(null);
  const single = mini || people.length < 2 ? undefined : people.find((p) => p.user_id === focus);
  const { grid, place } = mini ? miniLayout(people, sharer) : layout(people, single ?? sharer);
  // Lots of people means small tiles, with smaller pictures and names to match.
  const tight = mini || people.length > 4;
  // Watching somebody's movie: everything around it dims, except while you're writing or have something open.
  const watchingMovie = !mini && !!sharer && sharer.user_id !== userId && (!single || single.id === sharer.id) && (!!extras.movie || movieBy === sharer.user_id);
  const dim = useLightsDown(watchingMovie && !panel && !text);
  const own = people.find((p) => p.user_id === userId);
  const shareStopped = !!own && (own.share_off || !mayShare(own));
  // Leave room to actually see the outfit.
  const rating = (extras.vote?.kind === "fit" && extras.vote.open) || !!party?.data.game;
  const playing = radio?.data.on ? radio : null, light = playing?.data.light, video = playing?.data.song?.source === "youtube";
  // A game and the radio's video at once: the chat steps aside until the game is over.
  const crowded = !!party?.data.game && !!video;
  const canChat = me.can_talk && (allow.chat || lead);

  return (
    <div ref={corner.box} data-dim={dim || undefined} role={mini ? "region" : undefined} aria-label={mini ? "Live window" : undefined} style={mini ? corner.style : light && !dim ? { boxShadow: `inset 0 0 110px -30px ${light}` } : undefined} className={`wc-live-room dark fixed flex flex-col text-white ${mini ? `z-[60] ${video ? "h-[26rem] w-[200px]" : "h-60 w-44"} rounded-2xl bg-neutral-950 shadow-2xl ring-1 ring-white/20` : "inset-0 z-[70] bg-[#0a0a0b]"}`}>
      {!mini && <header className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ProfileAvatar src={resolveAvatar(state.host.avatar_url)} name={state.host.username} className="size-10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{state.title}</p>
            <p className="flex items-center gap-1.5 text-[11px] font-bold"><span className="rounded-full bg-[#e5173f] px-1.5 py-px">LIVE</span><span className="text-white/75">{state.is_public ? "Public" : "Friends"}</span><span className="flex items-center gap-1 text-white/75"><Eye aria-label="Watching" className="size-3" />{state.watching}</span></p>
          </div>
        </div>
        <button type="button" aria-label="Look around the app" className={round} onClick={act.minimize}><ChevronDown aria-hidden className="size-6" /></button>
        <button type="button" aria-label="Settings" className={round} onClick={() => setPanel("settings")}><Settings aria-hidden className="size-5" /></button>
        <button type="button" aria-label={me.host ? "End live" : "Leave live"} className={round} onClick={() => (me.host ? setPanel("leave") : act.leave())}><X aria-hidden className="size-5" /></button>
      </header>}
      {!mini && <div className="mt-2 shrink-0"><LiveLights /></div>}
      {!mini && bosses.filter((b) => b.id !== userId).map((b) => <p key={b.id} className="mx-3 mt-2 w-fit rounded-full bg-white/12 px-3 py-1.5 text-xs"><strong>@{b.username}</strong>, who {looks.find((l) => l.id === b.id)?.top === false ? "helps run" : "runs"} Wontchange, is here</p>)}
      {!mini && (trouble || me.muted) && <p role="status" className="mx-3 mt-2 w-fit rounded-full bg-white/12 px-3 py-1.5 text-xs">{trouble ?? "The host muted you"}</p>}
      {!mini && me.role === "stage" && pushToTalk && onComputer() && !quiet && <p className="mx-3 mt-2 w-fit rounded-full bg-white/12 px-3 py-1.5 text-xs">Hold <strong>{keyName(talkKey)}</strong> to talk</p>}

      {!mini && sharing && movie && shareSound !== "none" && <p role="status" className="mx-3 mt-2 w-fit rounded-full bg-white/12 px-3 py-1.5 text-xs">Movie mode is on</p>}
      {!mini && sharing && shareSound === "on" && cleaning !== null && <div className="mx-3 mt-2 flex items-center gap-3 rounded-2xl bg-white/12 px-3 py-2 text-xs"><p role="status" className="min-w-0 flex-1">{cleaning ? "Taking voices out of your movie's sound. It gets better after people have talked for a bit." : "People may hear themselves in your movie's sound."}</p><button type="button" aria-pressed={cleaning} onClick={() => act.setCleaning(!cleaning)} className="min-h-11 shrink-0 rounded-full bg-white px-4 font-bold text-black">{cleaning ? "Turn off" : "Remove echo"}</button></div>}
      {!mini && sharing && shareSound !== "none" && canPhoneShare() && <p role="status" className="mx-3 mt-2 rounded-2xl bg-white/12 px-3 py-2 text-xs">Everyone can see your phone's screen{shareSound === "on" ? " and hear its sound" : ""}, even when you leave Wontchange.</p>}
      {!mini && sharing && shareSound === "none" && <p role="status" className="mx-3 mt-2 rounded-2xl bg-white/12 px-3 py-2 text-xs">{canPhoneShare() ? "Everyone can see your phone's screen, even when you leave Wontchange. They hear you, but not your phone's sound." : noSound(movie)}</p>}

      {playing && <RadioTile radio={playing} mini={mini} hush={!!party?.data.game && "file" in party.data.game && !!party.data.game.file} onOpen={() => setPanel("radio")} />}
      <div ref={stageRef} data-lit className={`relative grid min-h-0 flex-1 ${mini ? "auto-rows-fr gap-1 p-1" : tight ? "mx-3 mt-3 gap-1.5" : "mx-3 mt-3 gap-2"} ${grid}`}>
        {people.map((p, i) => <Tile key={p.id} mini={mini} royal={glowOf(p.user_id)} lit={p.id === sharer?.id} tight={tight && single?.id !== p.id} focused={single?.id === p.id} aside={!!single && single.id !== p.id} onFocus={mini || people.length < 2 ? undefined : () => setFocus(single?.id === p.id ? null : p.user_id)} voicesOff={voicesOff} onVoicesOff={setVoicesOff} glow={p.user_id === userId && picked !== undefined ? picked ?? undefined : extras.glow?.[p.user_id]} person={p} avatar={resolveAvatar(p.avatar_url)} own={p.user_id === userId} mirror={p.user_id === userId && !p.screen && !backCam && mirror} stream={p.user_id === userId ? mine : streams[p.id] ?? null} screenSound={sounds[p.id] ?? null} shareSound={shareSound} onShareSound={act.setShareSound} quiet={p.user_id === userId ? quiet : p.quiet} off={voice || (p.user_id === userId ? camOff : p.cam_off && !p.screen)} shareAllowed={mayShare(p)} place={place(p, i)} onBlocked={blocked} />)}
        {!stage.length && <p className="self-center text-center text-sm text-white/75">Waiting for the host…</p>}
        {mini && <button type="button" aria-label="Back to the live" {...corner.handle} onClick={() => { if (corner.dragged.current) corner.dragged.current = false; else act.expand(); }} className="absolute inset-0 z-10 touch-none rounded-2xl"><span className="absolute left-2.5 top-2.5 rounded-full bg-[#e5173f] px-2 py-0.5 text-[11px] font-bold">LIVE</span></button>}
        {silenced.length > 0 && <button type="button" onClick={() => { silenced.forEach((s) => void s.play().catch(() => undefined)); setSilenced([]); }} className={`absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-white font-bold text-black ${mini ? "min-h-11 px-4 text-xs" : "px-5 py-3 text-sm"}`}>Tap for sound</button>}
      </div>
      {!mini && extras.vote && <VoteCard vote={extras.vote} userId={userId} host={lead} busy={busy} act={act} />}
      {!mini && party && <GameCard party={party} userId={userId} tight={crowded} />}
      {!mini && party && <HypeMeter party={party} />}
      {!mini && <Floating total={state.hearts} />}

      {!mini && <div className="relative z-10 grid grid-cols-1 gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {!hideChat && !rating && extras.pinned && (
          <p className="flex items-center gap-2 rounded-2xl bg-white/12 px-3 py-2 text-sm"><Pin aria-label="Pinned" className="size-4 shrink-0" /><span className="min-w-0 flex-1 break-words"><strong>{extras.pinned.username}</strong> {extras.pinned.body}</span>{lead && <button type="button" aria-label="Unpin" disabled={busy} onClick={() => act.pin(null)} className="grid size-8 shrink-0 place-items-center"><X aria-hidden className="size-4" /></button>}</p>
        )}
        {!hideChat && !crowded && (
          <ul ref={chat} aria-label="Live chat" className={`mr-14 space-y-2 overflow-y-auto text-sm ${rating ? "h-[8dvh]" : "h-[22dvh]"}`}>
            {!state.chat.length && <li className="text-white/60">No messages yet.</li>}
            {state.chat.map((m) => <li key={m.id} className="flex items-start gap-2"><ProfileAvatar src={resolveAvatar(m.avatar_url)} name={m.username} className="size-8 text-xs" /><p className="min-w-0 break-words rounded-2xl bg-white/10 px-3 py-1.5" style={bubbleShape(lookFor(m.user_id))}><span className="flex items-center gap-1.5 text-[11px] font-bold text-white/70"><OwnerName userId={m.user_id}>{m.username}</OwnerName><StreakTag n={party?.data.streaks[m.user_id]} /></span>{m.body}</p>{lead && extras.pinned?.id !== m.id && <button type="button" aria-label={`Pin ${m.username}'s message`} disabled={busy} onClick={() => act.pin(m.id)} className="grid size-8 shrink-0 place-items-center text-white/60"><Pin aria-hidden className="size-4" /></button>}</li>)}
          </ul>
        )}
        {joined.person && !rating && <JoinedBar key={joined.person.id} person={joined.person} full={stage.length >= PANEL} avatar={resolveAvatar(joined.person.avatar_url)} onGo={() => crowd.bringUp(joined.person!.id)} onClose={joined.dismiss} />}
        <div className="flex flex-wrap items-center gap-2">
          {me.role === "stage" && <>
            <button type="button" aria-pressed={quiet} aria-label={quiet ? "Unmute yourself" : "Mute yourself"} onClick={() => act.setQuiet(!quiet)} className={`${round} ${quiet ? "bg-white text-black" : ""}`}>{quiet ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}</button>
            {!voice && <button type="button" aria-pressed={!camOff && !sharing} aria-label={camOff || sharing ? "Turn camera on" : "Turn camera off"} disabled={busy} onClick={() => act.setCamera(camOff || sharing)} className={`${round} ${camOff ? "bg-white text-black" : ""}`}>{camOff || sharing ? <VideoOff aria-hidden className="size-5" /> : <Video aria-hidden className="size-5" />}</button>}
            {!voice && !camOff && !sharing && <button type="button" aria-label="Flip camera" onClick={act.flip} className={round}><RefreshCw aria-hidden className="size-5" /></button>}
            {!voice && canShare && !shareStopped && <button type="button" aria-pressed={sharing} aria-label={sharing ? "Stop sharing your screen" : "Share your screen"} disabled={busy} onClick={() => (sharing ? act.setSharing(false) : setPanel("share"))} className={`${round} ${sharing ? "bg-white text-black" : ""}`}><MonitorUp aria-hidden className="size-5" /></button>}
            {!me.host && <button type="button" disabled={busy} onClick={act.stepOff} className={`${pill} bg-white/12`}>Step off</button>}
          </>}
          {me.role === "stage" && <button type="button" aria-label="Play" onClick={() => setPanel("play")} className={round}><Trophy aria-hidden className="size-5" /></button>}
          {me.role === "stage" && <button type="button" aria-label="Soundboard" onClick={() => setPanel("sounds")} className={round}><Music2 aria-hidden className="size-5" /></button>}
          {radio && (radio.data.on || radio.data.runs || radio.data.booth) && <button type="button" aria-label="Radio" onClick={() => setPanel("radio")} className={`${round} ${radio.data.on ? "bg-[#ff5fa2] text-black" : ""}`}><Radio aria-hidden className="size-5" /></button>}
          <button type="button" aria-label="Invite people" onClick={() => setPanel("invite")} className={`${pill} flex h-12 items-center gap-1.5 bg-white/12`}><UserPlus aria-hidden className="size-4" />Invite people</button>
          {runs && <button type="button" onClick={() => setPanel("people")} className={`${pill} flex h-12 items-center gap-1.5 ${asking ? "bg-white text-black" : "bg-white/12"}`}><Users aria-hidden className="size-4" />{asking ? `${asking} ${asking === 1 ? "wants" : "want"} to join` : "People"}</button>}
          {!me.host && me.can_talk && me.role === "watching" && (extras.up ? <>
            <p className="w-full text-sm">{me.owner ? "You can go up any time." : extras.back ? "Welcome back. Your spot is still here." : <><strong>@{extras.up}</strong> invited you up.</>}</p>
            <button type="button" disabled={busy} onClick={() => act.stepUp(false)} className={`${pill} bg-white text-black`}>Go up</button>
            {!voice && <button type="button" disabled={busy} onClick={() => act.stepUp(true)} className={`${pill} bg-white/12`}>Go up with camera off</button>}
          </> : allow.ask ? <>
            <button type="button" disabled={busy} onClick={() => act.ask(false)} className={`${pill} bg-white text-black`}>Ask to join</button>
            {!voice && <button type="button" disabled={busy} onClick={() => act.ask(true)} className={`${pill} bg-white/12`}>Join with camera off</button>}
          </> : <p className="text-xs text-white/75">The host isn't letting people join right now.</p>)}
          {me.role === "asking" && <button type="button" disabled={busy} onClick={act.stopAsking} className={`${pill} bg-white/12`}>Waiting for the host. Cancel</button>}
          {!me.host && me.staff && <button type="button" disabled={busy} onClick={() => setPanel("leave")} className={`${pill} bg-[#e5173f]`}>{me.owner ? "End live" : "End as moderator"}</button>}
        </div>
        <div className="flex items-center gap-2">
          {canChat ? (
            <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); const body = text.trim(); if (!body || sending) return; setSending(true); void act.say(body).then((ok) => { if (ok) setText(""); }).finally(() => setSending(false)); }}>
              <input aria-label="Say something" maxLength={200} placeholder={extras.slow && !lead ? `Say something (every ${extras.slow}s)` : "Say something"} enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)} className="h-12 min-w-0 flex-1 rounded-full bg-white/12 px-4 text-base text-white placeholder:text-white/60" />
              {text.trim() && <button type="submit" disabled={sending} className={`${pill} bg-white text-black`}>{sending ? "…" : "Send"}</button>}
            </form>
          ) : <p className="min-w-0 flex-1 text-xs text-white/75">{me.can_talk ? "The host turned chat off." : "You're watching. Chat and joining are for members approved as 18+."}</p>}
          {!me.host && <button type="button" aria-label="Report this live" onClick={() => setPanel("report")} className={round}><Flag aria-hidden className="size-5" /></button>}
          <button type="button" aria-label="Send a heart" onClick={act.heart} className={round}><Heart aria-hidden fill="currentColor" className="size-5 text-[#ff3b5c]" /></button>
        </div>
      </div>}

      {mini && me.role === "watching" && extras.up && me.can_talk && <button type="button" onClick={act.expand} className="mx-1 min-h-9 rounded-lg bg-white px-2 text-xs font-bold text-black">You're invited up</button>}
      {mini && <div className="flex shrink-0 items-center justify-end p-1">
        {me.role === "stage" ? <>
          <button type="button" aria-pressed={quiet} aria-label={quiet ? "Unmute yourself" : "Mute yourself"} onClick={() => act.setQuiet(!quiet)} className={`${small} mr-auto ${quiet ? "bg-white text-black" : ""}`}>{quiet ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}</button>
          {!voice && <button type="button" aria-pressed={!camOff && !sharing} aria-label={camOff || sharing ? "Turn camera on" : "Turn camera off"} disabled={busy} onClick={() => act.setCamera(camOff || sharing)} className={`${small} mr-auto ${camOff ? "bg-white text-black" : ""}`}>{camOff || sharing ? <VideoOff aria-hidden className="size-5" /> : <Video aria-hidden className="size-5" />}</button>}
        </> : <p className="mr-auto min-w-0 truncate pl-2 text-xs font-bold">@{state.host.username}</p>}
        <button type="button" aria-label={me.host ? "End live" : "Leave live"} onClick={() => { if (me.host) { setPanel("leave"); act.expand(); } else act.leave(); }} className={small}><X aria-hidden className="size-5" /></button>
      </div>}

      {!mini && arrived && <Entrance key={arrived.id} name={arrived.called ?? `@${arrived.username}`} line="is here" colors={arrived.colors} onDone={() => setArrivals((all) => all.filter((id) => id !== arrived.id))} />}
      {/* Always here, so shrinking the live and coming back doesn't play them again. */}
      <Curtains on={!!extras.movie && !mini} title={state.title} />

      {panel && !mini && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/60 sm:items-center sm:justify-center" onClick={(e) => { if (e.target === e.currentTarget) setPanel(null); }}>
          <div role="dialog" aria-modal="true" aria-label={{ people: "People", report: "Report this live", leave: "End this live", settings: "Settings", play: "Play", invite: "Invite people up", sounds: "Soundboard", share: "Share your screen", radio: "Radio", streaks: "Win streaks" }[panel]} className={`grid max-h-[75dvh] w-full grid-cols-1 gap-4 overflow-y-auto rounded-t-3xl bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm sm:rounded-3xl ${panel === "settings" ? "content-start sm:h-[36rem] sm:max-w-3xl sm:p-6" : panel === "sounds" ? "sm:max-w-xl" : "sm:max-w-md"}`}>
            {panel === "leave" && <>
              <h2 className="text-lg font-bold">End this live?</h2>
              <p className="text-white/75">It stops for everyone. Nothing was recorded.{me.host && " Or just leave: people can stay, and you can come back."}</p>
              <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={act.end} className={`${pill} bg-[#e5173f]`}>End live</button>{me.host && <button type="button" onClick={act.leave} className={`${pill} bg-white text-black`}>Just leave</button>}<button type="button" onClick={() => setPanel(null)} className={`${pill} bg-white/15`}>Keep going</button></div>
            </>}
            {panel === "report" && <>
              <h2 className="text-lg font-bold">What's wrong?</h2>
              <p className="text-white/75">Moderators get this right away. The host won't know it was you.</p>
              <div className="grid gap-2">{REPORT_REASONS.map((r) => <button key={r} type="button" disabled={busy} onClick={() => { act.report(r); setPanel(null); }} className="rounded-xl bg-white/10 px-4 py-3 text-left">{r}</button>)}</div>
            </>}
            {panel === "settings" && <>
              <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Settings</h2><button type="button" onClick={() => setPanel(null)} className={`${pill} bg-white/15`}>Done</button></div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-8">
              <nav aria-label="Settings pages" className="flex gap-1 sm:flex-col">{([["live", "This live"], ["voice", "Voice"], ["camera", "Camera"], ["sounds", "Sounds"]] as const).map(([id, name]) => <button key={id} type="button" aria-current={page === id ? "page" : undefined} onClick={() => setPage(id)} className={`min-h-11 flex-1 rounded-xl px-2 font-bold sm:px-4 sm:flex-none sm:text-left ${page === id ? "bg-white text-black" : "hover:bg-white/10"}`}>{name}</button>)}</nav>
              <div className="min-w-0">
              {page === "voice" && <><VoiceSettings live={mine} people={stage.filter((p) => p.user_id !== userId)} /><GlowSettings /></>}
              {page === "camera" && <CameraSettings live={mine && !camOff && !sharing ? mine : null} />}
              {page === "sounds" && <CustomSoundSettings />}
              {page === "live" && <div className="grid grid-cols-1 gap-4">
              <Section title="You">
                {me.role === "stage" && <>
                  <Toggle label="Microphone" on={!quiet} onChange={(on) => act.setQuiet(!on)} />
                  {!voice && <Toggle label="Camera" on={!camOff && !sharing} disabled={busy} onChange={act.setCamera} />}
                  {!voice && <Toggle label="Share your screen" note={!canShare ? "Phones can't share a screen from a web app. It works in the iPhone app and on a computer." : shareStopped ? "The host turned this off." : undefined} on={sharing} disabled={busy || !canShare || (shareStopped && !sharing)} onChange={(on) => (on ? setPanel("share") : act.setSharing(false))} />}
                  {sharing && shareSound !== "none" && <Toggle label="Your screen's sound" on={shareSound === "on"} onChange={act.setShareSound} />}
                  {homeScreenApp && <p className="py-2 text-xs text-white/70">iPhones cut the mic when you leave a Home Screen app. Leaving the app takes you off the live until you open it again. Opening Wontchange in Safari may let you keep talking while you use other apps.</p>}
                </>}
                <Toggle label="Show chat" on={!hideChat} onChange={(on) => setHideChat(!on)} />
              </Section>
              {lead && <Section title="Everyone else">
                <Toggle label="Let people ask to join" note="When this is off, only people you invite can come up." on={allow.ask} disabled={busy} onChange={(ask) => act.options({ ...allow, ask })} />
                <Toggle label="Let people chat" on={allow.chat} disabled={busy} onChange={(chatOn) => act.options({ ...allow, chat: chatOn })} />
                <Toggle label="Movie night" note="Red curtains open for everyone who comes in" on={!!extras.movie} disabled={busy} onChange={act.movieNight} />
                <Toggle label="Slow chat" note="One message every 10 seconds each" on={extras.slow > 0} disabled={busy} onChange={(on) => act.slow(on ? 10 : 0)} />
                <Toggle label="Let people share their screen" on={allow.share} disabled={busy} onChange={(share) => act.options({ ...allow, share })} />
                <Toggle label="Let people use the soundboard" note="You can always use it" on={extras.sounds !== false} disabled={busy} onChange={act.allowSounds} />
              </Section>}
              </div>}
              </div>
              </div>
            </>}
            {panel === "share" && canPhoneShare() && <>
              <h2 className="text-lg font-bold">Share your phone's screen</h2>
              <p className="text-white/85">Everyone in the live will see everything on your screen, in every app, until you stop. That includes messages, notifications and passwords you type.</p>
              <p className="text-white/75">Turn on Do Not Disturb first. Some movie apps show up black or silent. {phoneSendsSound() ? "Your phone's sound goes out too. Headphones keep your mic from picking it up a second time." : "Update Wontchange to share your phone's sound too."}</p>
              <button type="button" disabled={busy} onClick={() => { setPanel(null); act.setSharing(true); }} className="rounded-2xl bg-white p-4 text-left text-black disabled:opacity-40"><strong className="block text-base">Continue</strong><span className="mt-1 block">Then tap Start Broadcast. To stop, tap the red dot at the top of your phone.</span></button>
            </>}
            {panel === "share" && !canPhoneShare() && <>
              <h2 className="text-lg font-bold">Share your screen</h2>
              <button type="button" disabled={busy} onClick={() => { setPanel(null); act.setSharing(true, true, true); }} className="rounded-2xl bg-white/10 p-4 text-left disabled:opacity-40"><strong className="block text-base">Just one tab</strong><span className="mt-1 block text-white/75">Best for a movie in your browser. Only that tab's picture and sound go out, so you hear everyone and nobody hears themselves.</span></button>
              <button type="button" disabled={busy} onClick={() => { setPanel(null); act.setSharing(true, true); }} className="rounded-2xl bg-white p-4 text-left text-black disabled:opacity-40"><strong className="block text-base">Movie mode</strong><span className="mt-1 block">Pick a tab, a window or a whole screen. The voices from the live stay out of its sound.</span></button>
              <button type="button" disabled={busy} onClick={() => { setPanel(null); act.setSharing(true, false); }} className="rounded-2xl bg-white/10 p-4 text-left disabled:opacity-40"><strong className="block text-base">Everything</strong><span className="mt-1 block text-white/75">Any screen or window. Your computer's sound comes too, if your browser can leave out the voices from the live.</span></button>
              <p className="text-white/75">Turn on the sound switch in the box where you pick. A tab shares only its own sound. A window or a whole screen shares everything your computer plays, so turn off notifications first. That needs an up-to-date Chrome or Edge on Windows or Mac, or a VR headset. Everyone can still talk. Headphones keep your mic from hearing the movie.</p>
            </>}
            {panel === "sounds" && <Soundboard allowed={me.role === "stage" && !me.muted && (lead || extras.sounds !== false)} muted={me.muted} onAdd={() => { setPage("sounds"); setPanel("settings"); }} act={act} />}
            {panel === "radio" && radio && <RadioPanel radio={radio} state={state} liveId={radio.liveId} userId={userId} onHorn={() => act.playSound("horn")} />}
            {panel === "invite" && <Invite friendsOnly={!state.is_public && !lead} act={act} resolveAvatar={resolveAvatar} here={<HereNow here={crowd.here ?? []} full={stage.length >= PANEL} avatar={resolveAvatar} onGo={crowd.bringUp} />} />}
            {panel === "streaks" && <Streaks userId={userId} />}
            {panel === "play" && <Play games={party && <StartGames party={party} stage={stage} close={() => setPanel(null)} onBoard={() => setPanel("streaks")} />} host={lead} onStage={me.role === "stage"} on={!!extras.vote?.open} busy={busy} act={act} close={() => setPanel(null)} />}
            {panel === "people" && runs && <>
              {invites.length > 0 && <Section title="Invited, waiting for your OK">
                {invites.map((p) => <div key={p.user_id} className="flex items-center gap-2 py-1.5"><ProfileAvatar src={resolveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="min-w-0 flex-1"><span className="block truncate">@{p.username}</span><span className="block truncate text-xs text-white/70">invited by @{p.by}</span></span><button type="button" disabled={busy} aria-label={`Let @${p.username} in`} onClick={() => act.answerInvite(p.user_id, true)} className={`${pill} bg-white text-black`}>OK</button><button type="button" disabled={busy} aria-label={`Don't let @${p.username} in`} onClick={() => act.answerInvite(p.user_id, false)} className={`${pill} bg-white/15`}>No</button></div>)}
              </Section>}
              {!!state.asking?.length && <Section title="Want to join">
                {state.asking!.map((p) => <div key={p.user_id} className="flex items-center gap-2 py-1.5"><ProfileAvatar src={resolveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="min-w-0 flex-1 truncate">@{p.username}</span><button type="button" disabled={busy || stage.length >= PANEL} onClick={() => act.answer(p.user_id, true)} className={`${pill} bg-white text-black`}>Let in</button><button type="button" disabled={busy} onClick={() => act.answer(p.user_id, false)} className={`${pill} bg-white/15`}>Not now</button></div>)}
                {stage.length >= PANEL && <p className="text-white/75">The panel is full. Take someone off to let another in.</p>}
              </Section>}
              <Section title="On the live">
                {stage.filter((p) => p.user_id !== userId && (lead || p.user_id !== state.host.id)).map((p) => <div key={p.id} className="grid grid-cols-1 gap-2 py-1.5"><span className="flex items-center gap-2"><ProfileAvatar src={resolveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="truncate">@{p.username}{helps(p.user_id) && ", helper"}</span></span><div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => act.mute(p.user_id, !p.muted)} className={`${pill} bg-white/15`}>{p.muted ? "Unmute" : "Mute"}</button>
                  {lead && p.user_id !== state.host.id && <HelperButton on={helps(p.user_id)} busy={busy} onChange={(on) => act.helper(p.user_id, on)} />}
                  {lead && p.screen && <button type="button" disabled={busy} onClick={() => act.share(p.user_id, !p.share_muted, false)} className={`${pill} bg-white/15`}>{p.share_muted ? "Unmute screen sound" : "Mute screen sound"}</button>}
                  {lead && (p.screen || p.share_off) && <button type="button" disabled={busy} onClick={() => act.share(p.user_id, p.share_muted, !p.share_off)} className={`${pill} bg-white/15`}>{p.share_off ? "Let them share again" : "Stop their screen share"}</button>}
                  {p.user_id !== state.host.id && <button type="button" disabled={busy} onClick={() => act.takeOff(p.user_id)} className={`${pill} bg-white/15`}>Take off</button>}
                  {(p.user_id !== state.host.id || me.owner) && <Out block={me.host} host={p.user_id === state.host.id} onGo={(block) => act.remove(p.user_id, block)} busy={busy} />}
                </div></div>)}
                {stage.length < 2 && <p className="text-white/75">Just you so far.</p>}
              </Section>
              <Section title="Watching">
                {others.map((p) => <div key={p.user_id} className="flex flex-wrap items-center gap-2 py-1.5"><span className="min-w-0 flex-1 truncate">@{p.username}{p.helper && ", helper"}</span>{lead && <HelperButton on={!!p.helper} busy={busy} onChange={(on) => act.helper(p.user_id, on)} />}<Out block={me.host} onGo={(block) => act.remove(p.user_id, block)} busy={busy} /></div>)}
                {!others.length && <p className="text-white/75">Nobody yet. People see your ring on their feed.</p>}
              </Section>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section><h3 className="mb-1 text-xs font-bold text-white/60">{title}</h3>{children}</section>;

function HelperButton({ on, busy, onChange }: { on: boolean; busy: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" disabled={busy} onClick={() => onChange(!on)} className={`${pill} bg-white/15`}>{on ? "Stop helping" : "Make helper"}</button>;
}

function Out({ onGo, busy, block, host = false }: { block: boolean; /** They started this live. */ host?: boolean; onGo: (block: boolean) => void; busy: boolean }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" onClick={() => setSure(true)} className={`${pill} bg-white/15`}>Remove</button>;
  return <><button type="button" disabled={busy} onClick={() => onGo(false)} className={`${pill} bg-[#e5173f]`}>Remove from live</button>{host && <span className="w-full text-xs text-white/75">The live keeps going without them, and they can't come back to it.</span>}{block && <button type="button" disabled={busy} onClick={() => onGo(true)} className={`${pill} bg-[#e5173f]`}>Remove and block</button>}</>;
}
