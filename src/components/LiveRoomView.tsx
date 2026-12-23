import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Eye, Flag, Heart, Mic, MicOff, MonitorUp, RefreshCw, Settings, Users, Video, VideoOff, X } from "lucide-react";
import { ProfileAvatar } from "@/components/ProfileBits";
import { watchTalking } from "@/lib/talking";
import { REPORT_REASONS, type LivePerson, type LiveState } from "@/lib/live";

export type LiveActions = {
  leave(): void; end(): void; ask(cameraOff: boolean): void; stopAsking(): void; stepOff(): void;
  answer(userId: string, yes: boolean): void; mute(userId: string, on: boolean): void; takeOff(userId: string): void; remove(userId: string, block: boolean): void;
  share(userId: string, muted: boolean, off: boolean): void; options(next: LiveState["allow"]): void;
  setQuiet(on: boolean): void; setCamera(on: boolean): void; setSharing(on: boolean): void; flip(): void; heart(): void; say(body: string): Promise<boolean>; report(reason: string): void;
};
const round = "grid size-12 shrink-0 place-items-center rounded-full bg-white/12 text-white disabled:opacity-40";
const pill = "rounded-full px-4 py-2.5 text-xs font-bold disabled:opacity-40";

function Tile({ person: p, avatar, stream, own, mirror, quiet, off, shareAllowed, place, onBlocked }: { person: LivePerson; avatar: string | null; stream: MediaStream | null; own: boolean; mirror: boolean; quiet: boolean; off: boolean; shareAllowed: boolean; place: string; onBlocked: (sound: HTMLAudioElement) => void }) {
  const video = useRef<HTMLVideoElement>(null), sound = useRef<HTMLAudioElement>(null), tile = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (video.current) { video.current.srcObject = stream; if (stream) void video.current.play()?.catch(() => undefined); }
    // Sound plays on its own, not inside the video: phones pause videos when you leave the app, but let sound carry on.
    const node = sound.current;
    if (!node) return;
    node.srcObject = stream ? new MediaStream(stream.getAudioTracks()) : null;
    const play = () => { if (stream && document.visibilityState === "visible" && node.paused) void node.play()?.catch((e: unknown) => { if (e instanceof DOMException && e.name === "NotAllowedError") onBlocked(node); }); };
    play();
    document.addEventListener("visibilitychange", play);
    return () => document.removeEventListener("visibilitychange", play);
  }, [stream, onBlocked]);
  const silent = p.muted || quiet, showing = !!stream && !off && !(p.screen && (p.share_off || !shareAllowed));
  // The glow around them follows their voice.
  useEffect(() => {
    if (!stream || silent) return;
    return watchTalking(stream, (level) => tile.current?.style.setProperty("--talk", String(level)));
  }, [stream, silent]);
  return (
    <div ref={tile} className={`wc-live-tile relative min-h-0 min-w-0 rounded-3xl ${place}`}>
      <div className="absolute inset-0 overflow-hidden rounded-3xl bg-neutral-900">
        {!showing && avatar && <img src={avatar} alt="" className="absolute inset-0 size-full scale-125 object-cover opacity-35 blur-2xl" />}
        <video ref={video} {...(showing ? { "data-live-video": "" } : {})} playsInline autoPlay muted className={`absolute inset-0 size-full ${p.screen ? "bg-black object-contain" : "object-cover"} ${showing ? "" : "opacity-0"} ${mirror ? "-scale-x-100" : ""}`} />
        {!own && <audio ref={sound} autoPlay muted={p.muted} />}
        {!showing && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 text-white">
            <div className="wc-live-talk relative rounded-full"><ProfileAvatar src={avatar} name={p.username} className="relative size-20 border-2 border-white/80 text-2xl sm:size-28" /></div>
            {!stream && <p className="text-xs text-white/75">{own ? "Starting…" : "Connecting…"}</p>}
          </div>
        )}
        <p className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white">{silent && <MicOff aria-label="Muted" className="size-3 shrink-0" />}{p.screen && <MonitorUp aria-label="Sharing their screen" className="size-3 shrink-0" />}<span className="truncate">{p.username}</span></p>
      </div>
    </div>
  );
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

const spans = ["", "col-span-6", "col-span-3", "col-span-2"];
/** Where each person goes. A shared screen takes the whole top, with everybody else in a row under it. */
function layout(stage: LivePerson[], shown: LivePerson | undefined) {
  if (shown) return { grid: stage.length > 1 ? "grid-cols-6 grid-rows-[minmax(0,1fr)_7.5rem]" : "", place: (p: LivePerson) => (p.id === shown.id ? (stage.length > 1 ? "order-first col-span-6" : "") : spans[stage.length - 1]!) };
  if (stage.length === 3) return { grid: "grid-cols-2 grid-rows-2", place: (_: LivePerson, i: number) => (i === 0 ? "col-span-2" : "") };
  return { grid: stage.length === 2 ? "grid-cols-2" : stage.length === 4 ? "grid-cols-2 grid-rows-2" : "", place: () => "" };
}

export function LiveRoomView({ state, userId, streams, mine, quiet, camOff, backCam, sharing, canShare, homeScreenApp, trouble, busy, stageRef, act, resolveAvatar }: {
  state: LiveState; userId: string; streams: Record<string, MediaStream>; mine: MediaStream | null; quiet: boolean; camOff: boolean; backCam: boolean; sharing: boolean; canShare: boolean; homeScreenApp: boolean; trouble: string | null; busy: boolean;
  stageRef: RefObject<HTMLDivElement | null>; act: LiveActions; resolveAvatar: (path: string | null) => string | null;
}) {
  const { me, stage, voice, allow } = state;
  const [panel, setPanel] = useState<"people" | "report" | "leave" | "settings" | null>(null);
  const [hideChat, setHideChat] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [silenced, setSilenced] = useState<HTMLAudioElement[]>([]);
  const [blocked] = useState(() => (sound: HTMLAudioElement) => setSilenced((all) => (all.includes(sound) ? all : [...all, sound])));
  const chat = useRef<HTMLUListElement>(null);
  const asking = state.asking?.length ?? 0;
  const lastMessage = state.chat[state.chat.length - 1]?.id;
  useEffect(() => { const list = chat.current; if (list) list.scrollTop = list.scrollHeight; }, [lastMessage, hideChat]);
  const others = (state.people ?? []).filter((p) => !stage.some((s) => s.user_id === p.user_id));
  const mayShare = (p: LivePerson) => allow.share || p.user_id === state.host.id;
  // Your own screen shows at once, without waiting for the next check-in.
  const people = stage.map((p) => (p.user_id === userId ? { ...p, screen: sharing } : p));
  const sharer = people.find((p) => p.screen && !p.share_off && mayShare(p));
  const { grid, place } = layout(people, sharer);
  const own = people.find((p) => p.user_id === userId);
  const shareStopped = !!own && (own.share_off || !mayShare(own));
  const canChat = me.can_talk && (allow.chat || me.host);

  return (
    <div className="dark fixed inset-0 z-[70] flex flex-col bg-[#0a0a0b] text-white">
      <header className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ProfileAvatar src={resolveAvatar(state.host.avatar_url)} name={state.host.username} className="size-10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{state.title}</p>
            <p className="flex items-center gap-1.5 text-[11px] font-bold"><span className="rounded-full bg-[#e5173f] px-1.5 py-px">LIVE</span><span className="text-white/75">{state.is_public ? "Public" : "Friends"}</span><span className="flex items-center gap-1 text-white/75"><Eye aria-label="Watching" className="size-3" />{state.watching}</span></p>
          </div>
        </div>
        <button type="button" aria-label="Settings" className={round} onClick={() => setPanel("settings")}><Settings aria-hidden className="size-5" /></button>
        <button type="button" aria-label={me.host ? "End live" : "Leave live"} className={round} onClick={() => (me.host ? setPanel("leave") : act.leave())}><X aria-hidden className="size-5" /></button>
      </header>
      {(trouble || me.muted) && <p role="status" className="mx-3 mt-2 w-fit rounded-full bg-white/12 px-3 py-1.5 text-xs">{trouble ?? "The host muted you"}</p>}

      <div ref={stageRef} className={`relative mx-3 mt-3 grid min-h-0 flex-1 gap-2 ${grid}`}>
        {people.map((p, i) => <Tile key={p.id} person={p} avatar={resolveAvatar(p.avatar_url)} own={p.user_id === userId} mirror={p.user_id === userId && !p.screen && !backCam} stream={p.user_id === userId ? mine : streams[p.id] ?? null} quiet={p.user_id === userId ? quiet : p.quiet} off={voice || (p.user_id === userId ? camOff : p.cam_off && !p.screen)} shareAllowed={mayShare(p)} place={place(p, i)} onBlocked={blocked} />)}
        {!stage.length && <p className="self-center text-center text-sm text-white/75">Waiting for the host…</p>}
        {silenced.length > 0 && <button type="button" onClick={() => { silenced.forEach((s) => void s.play().catch(() => undefined)); setSilenced([]); }} className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-5 py-3 text-sm font-bold text-black">Tap for sound</button>}
      </div>
      <Floating total={state.hearts} />

      <div className="relative z-10 grid grid-cols-1 gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {!hideChat && (
          <ul ref={chat} aria-label="Live chat" className="mr-14 h-[22dvh] space-y-2 overflow-y-auto text-sm">
            {!state.chat.length && <li className="text-white/60">No messages yet.</li>}
            {state.chat.map((m) => <li key={m.id} className="flex items-start gap-2"><ProfileAvatar src={resolveAvatar(m.avatar_url)} name={m.username} className="size-8 text-xs" /><p className="min-w-0 break-words rounded-2xl bg-white/10 px-3 py-1.5"><span className="block text-[11px] font-bold text-white/70">{m.username}</span>{m.body}</p></li>)}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {me.role === "stage" && <>
            <button type="button" aria-pressed={quiet} aria-label={quiet ? "Unmute yourself" : "Mute yourself"} onClick={() => act.setQuiet(!quiet)} className={`${round} ${quiet ? "bg-white text-black" : ""}`}>{quiet ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}</button>
            {!voice && <button type="button" aria-pressed={!camOff && !sharing} aria-label={camOff || sharing ? "Turn camera on" : "Turn camera off"} disabled={busy} onClick={() => act.setCamera(camOff || sharing)} className={`${round} ${camOff ? "bg-white text-black" : ""}`}>{camOff || sharing ? <VideoOff aria-hidden className="size-5" /> : <Video aria-hidden className="size-5" />}</button>}
            {!voice && !camOff && !sharing && <button type="button" aria-label="Flip camera" onClick={act.flip} className={round}><RefreshCw aria-hidden className="size-5" /></button>}
            {!voice && canShare && !shareStopped && <button type="button" aria-pressed={sharing} aria-label={sharing ? "Stop sharing your screen" : "Share your screen"} disabled={busy} onClick={() => act.setSharing(!sharing)} className={`${round} ${sharing ? "bg-white text-black" : ""}`}><MonitorUp aria-hidden className="size-5" /></button>}
            {!me.host && <button type="button" disabled={busy} onClick={act.stepOff} className={`${pill} bg-white/12`}>Step off</button>}
          </>}
          {me.host && <button type="button" onClick={() => setPanel("people")} className={`${pill} flex h-12 items-center gap-1.5 ${asking ? "bg-white text-black" : "bg-white/12"}`}><Users aria-hidden className="size-4" />{asking ? `${asking} ${asking === 1 ? "wants" : "want"} to join` : "People"}</button>}
          {!me.host && me.can_talk && me.role === "watching" && (allow.ask ? <>
            <button type="button" disabled={busy} onClick={() => act.ask(false)} className={`${pill} bg-white text-black`}>Ask to join</button>
            {!voice && <button type="button" disabled={busy} onClick={() => act.ask(true)} className={`${pill} bg-white/12`}>Join with camera off</button>}
          </> : <p className="text-xs text-white/75">The host isn't letting people join right now.</p>)}
          {me.role === "asking" && <button type="button" disabled={busy} onClick={act.stopAsking} className={`${pill} bg-white/12`}>Waiting for the host. Cancel</button>}
          {!me.host && me.staff && <button type="button" disabled={busy} onClick={() => setPanel("leave")} className={`${pill} bg-[#e5173f]`}>End as moderator</button>}
        </div>
        <div className="flex items-center gap-2">
          {canChat ? (
            <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); const body = text.trim(); if (!body || sending) return; setSending(true); void act.say(body).then((ok) => { if (ok) setText(""); }).finally(() => setSending(false)); }}>
              <input aria-label="Say something" maxLength={200} placeholder="Say something" enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)} className="h-12 min-w-0 flex-1 rounded-full bg-white/12 px-4 text-base text-white placeholder:text-white/60" />
              {text.trim() && <button type="submit" disabled={sending} className={`${pill} bg-white text-black`}>{sending ? "…" : "Send"}</button>}
            </form>
          ) : <p className="min-w-0 flex-1 text-xs text-white/75">{me.can_talk ? "The host turned chat off." : "You're watching. Chat and joining are for members approved as 18+."}</p>}
          {!me.host && <button type="button" aria-label="Report this live" onClick={() => setPanel("report")} className={round}><Flag aria-hidden className="size-5" /></button>}
          <button type="button" aria-label="Send a heart" onClick={act.heart} className={round}><Heart aria-hidden fill="currentColor" className="size-5 text-[#ff3b5c]" /></button>
        </div>
      </div>

      {panel && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/60 sm:items-center sm:justify-center" onClick={(e) => { if (e.target === e.currentTarget) setPanel(null); }}>
          <div role="dialog" aria-modal="true" aria-label={{ people: "People", report: "Report this live", leave: "End this live", settings: "Settings" }[panel]} className="grid max-h-[75dvh] w-full grid-cols-1 gap-4 overflow-y-auto rounded-t-3xl bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm sm:max-w-md sm:rounded-3xl">
            {panel === "leave" && <>
              <h2 className="text-lg font-bold">End this live?</h2>
              <p className="text-white/75">It stops for everyone. Nothing was recorded.</p>
              <div className="flex gap-2"><button type="button" disabled={busy} onClick={act.end} className={`${pill} bg-[#e5173f]`}>End live</button><button type="button" onClick={() => setPanel(null)} className={`${pill} bg-white/15`}>Keep going</button></div>
            </>}
            {panel === "report" && <>
              <h2 className="text-lg font-bold">What's wrong?</h2>
              <p className="text-white/75">Moderators get this right away. The host won't know it was you.</p>
              <div className="grid gap-2">{REPORT_REASONS.map((r) => <button key={r} type="button" disabled={busy} onClick={() => { act.report(r); setPanel(null); }} className="rounded-xl bg-white/10 px-4 py-3 text-left">{r}</button>)}</div>
            </>}
            {panel === "settings" && <>
              <h2 className="text-lg font-bold">Settings</h2>
              <Section title="You">
                {me.role === "stage" && <>
                  <Toggle label="Microphone" on={!quiet} onChange={(on) => act.setQuiet(!on)} />
                  {!voice && <Toggle label="Camera" on={!camOff && !sharing} disabled={busy} onChange={act.setCamera} />}
                  {!voice && <Toggle label="Share your screen" note={!canShare ? "Phones can't share a screen from a web app. It works on a computer." : shareStopped ? "The host turned this off." : undefined} on={sharing} disabled={busy || !canShare || (shareStopped && !sharing)} onChange={act.setSharing} />}
                  {homeScreenApp && <p className="py-2 text-xs text-white/70">iPhones cut the mic when you leave a Home Screen app. Open Wontchange in Safari to keep talking while you use other apps. Your spot is held for 2 minutes either way.</p>}
                </>}
                <Toggle label="Show chat" on={!hideChat} onChange={(on) => setHideChat(!on)} />
              </Section>
              {me.host && <Section title="Everyone else">
                <Toggle label="Let people ask to join" on={allow.ask} disabled={busy} onChange={(ask) => act.options({ ...allow, ask })} />
                <Toggle label="Let people chat" on={allow.chat} disabled={busy} onChange={(chatOn) => act.options({ ...allow, chat: chatOn })} />
                <Toggle label="Let people share their screen" on={allow.share} disabled={busy} onChange={(share) => act.options({ ...allow, share })} />
              </Section>}
              <button type="button" onClick={() => setPanel(null)} className={`${pill} w-fit bg-white/15`}>Done</button>
            </>}
            {panel === "people" && me.host && <>
              {!!asking && <Section title="Want to join">
                {state.asking!.map((p) => <div key={p.user_id} className="flex items-center gap-2 py-1.5"><ProfileAvatar src={resolveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="min-w-0 flex-1 truncate">@{p.username}</span><button type="button" disabled={busy || stage.length >= 4} onClick={() => act.answer(p.user_id, true)} className={`${pill} bg-white text-black`}>Let in</button><button type="button" disabled={busy} onClick={() => act.answer(p.user_id, false)} className={`${pill} bg-white/15`}>Not now</button></div>)}
                {stage.length >= 4 && <p className="text-white/75">Four people are on. Take someone off to let another in.</p>}
              </Section>}
              <Section title="On the live">
                {stage.filter((p) => p.user_id !== userId).map((p) => <div key={p.id} className="grid grid-cols-1 gap-2 py-1.5"><span className="flex items-center gap-2"><ProfileAvatar src={resolveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="truncate">@{p.username}</span></span><div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => act.mute(p.user_id, !p.muted)} className={`${pill} bg-white/15`}>{p.muted ? "Unmute" : "Mute"}</button>
                  {p.screen && <button type="button" disabled={busy} onClick={() => act.share(p.user_id, !p.share_muted, false)} className={`${pill} bg-white/15`}>{p.share_muted ? "Unmute screen sound" : "Mute screen sound"}</button>}
                  {(p.screen || p.share_off) && <button type="button" disabled={busy} onClick={() => act.share(p.user_id, p.share_muted, !p.share_off)} className={`${pill} bg-white/15`}>{p.share_off ? "Let them share again" : "Stop their screen share"}</button>}
                  <button type="button" disabled={busy} onClick={() => act.takeOff(p.user_id)} className={`${pill} bg-white/15`}>Take off</button>
                  <Out onGo={(block) => act.remove(p.user_id, block)} busy={busy} />
                </div></div>)}
                {stage.length < 2 && <p className="text-white/75">Just you so far.</p>}
              </Section>
              <Section title="Watching">
                {others.map((p) => <div key={p.user_id} className="flex flex-wrap items-center gap-2 py-1.5"><span className="min-w-0 flex-1 truncate">@{p.username}</span><Out onGo={(block) => act.remove(p.user_id, block)} busy={busy} /></div>)}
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

function Out({ onGo, busy }: { onGo: (block: boolean) => void; busy: boolean }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" onClick={() => setSure(true)} className={`${pill} bg-white/15`}>Remove</button>;
  return <><button type="button" disabled={busy} onClick={() => onGo(false)} className={`${pill} bg-[#e5173f]`}>Remove from live</button><button type="button" disabled={busy} onClick={() => onGo(true)} className={`${pill} bg-[#e5173f]`}>Remove and block</button></>;
}
