import { useEffect, useRef, useState, type RefObject } from "react";
import { Eye, Flag, Heart, Mic, MicOff, RefreshCw, Users, Video, VideoOff, X } from "lucide-react";
import { ProfileAvatar } from "@/components/ProfileBits";
import { watchTalking } from "@/lib/talking";
import { REPORT_REASONS, type LiveState } from "@/lib/live";

export type LiveActions = {
  leave(): void; end(): void; ask(cameraOff: boolean): void; setCamera(on: boolean): void; stopAsking(): void; stepOff(): void;
  answer(userId: string, yes: boolean): void; mute(userId: string, on: boolean): void; takeOff(userId: string): void; remove(userId: string, block: boolean): void;
  setQuiet(on: boolean): void; flip(): void; heart(): void; say(body: string): Promise<boolean>; report(reason: string): void;
};
const round = "grid size-11 shrink-0 place-items-center rounded-full bg-black/50 text-white backdrop-blur-md disabled:opacity-40";
const pill = "rounded-full px-3 py-2 text-xs font-bold disabled:opacity-40";

function Tile({ name, avatar, stream, own, muted, quiet, off, place, tag, onBlocked }: { name: string; avatar: string | null; stream: MediaStream | null; own: boolean; muted: boolean; quiet: boolean; off: boolean; place: string; tag: string; onBlocked: (video: HTMLVideoElement) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    node.srcObject = stream;
    // Phones refuse sound until you've touched the page. The room then shows a "Tap for sound" button.
    if (stream) void node.play().catch((e: unknown) => { if (!own && e instanceof DOMException && e.name === "NotAllowedError") onBlocked(node); });
  }, [stream, own, onBlocked]);
  const silent = muted || quiet, showing = !!stream && !off;
  // Their picture moves with their voice while there's no camera to look at.
  const face = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!stream || !off || silent) return;
    return watchTalking(stream, (level) => face.current?.style.setProperty("--talk", String(level)));
  }, [stream, off, silent]);
  return (
    <div className={`relative min-h-0 min-w-0 overflow-hidden bg-neutral-900 ${place}`}>
      <video ref={video} {...(showing ? { "data-live-video": "" } : {})} playsInline autoPlay muted={own || muted} className={`absolute inset-0 size-full object-cover ${showing ? "" : "opacity-0"} ${own ? "-scale-x-100" : ""}`} />
      {!showing && (
        <div className={`absolute inset-0 grid justify-items-center gap-3 text-white ${tag === "top-24" ? "place-content-center" : "content-start justify-center pt-14"}`}>
          <div ref={face} className="wc-live-talk relative rounded-full"><ProfileAvatar src={avatar} name={name} className="relative size-24 text-3xl" /></div>
          {!stream && <p className="text-xs text-white/70">{own ? "Starting…" : "Connecting…"}</p>}
        </div>
      )}
      <p className={`absolute right-2 ${tag} flex max-w-[80%] items-center gap-1 truncate rounded-full bg-black/50 px-2 py-1 text-[11px] font-medium text-white`}>{silent && <MicOff aria-label="Muted" className="size-3" />}@{name}</p>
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

export function LiveRoomView({ state, userId, streams, mine, quiet, camOff, trouble, busy, stageRef, act, resolveAvatar }: {
  state: LiveState; userId: string; streams: Record<string, MediaStream>; mine: MediaStream | null; quiet: boolean; camOff: boolean; trouble: string | null; busy: boolean;
  stageRef: RefObject<HTMLDivElement | null>; act: LiveActions; resolveAvatar: (path: string | null) => string | null;
}) {
  const { me, stage, voice } = state;
  const [panel, setPanel] = useState<"people" | "report" | "leave" | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [silenced, setSilenced] = useState<HTMLVideoElement[]>([]);
  const [blocked] = useState(() => (video: HTMLVideoElement) => setSilenced((all) => (all.includes(video) ? all : [...all, video])));
  const [tapped, setTapped] = useState(0);
  const chat = useRef<HTMLUListElement>(null);
  const asking = state.asking?.length ?? 0;
  const lastMessage = state.chat[state.chat.length - 1]?.id;
  useEffect(() => { const list = chat.current; if (list) list.scrollTop = list.scrollHeight; }, [lastMessage]);
  const grid = stage.length <= 1 ? "" : stage.length === 2 ? "grid-rows-2 sm:grid-cols-2 sm:grid-rows-1" : "grid-cols-2 grid-rows-2";
  const others = (state.people ?? []).filter((p) => !stage.some((s) => s.user_id === p.user_id));

  return (
    <div className="dark fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div ref={stageRef} className={`absolute inset-0 grid gap-0.5 ${grid}`}>
        {stage.map((p, i) => <Tile key={p.id} name={p.username} avatar={resolveAvatar(p.avatar_url)} own={p.user_id === userId} stream={p.user_id === userId ? mine : streams[p.id] ?? null} muted={p.muted} quiet={p.user_id === userId ? quiet : p.quiet} off={voice || (p.user_id === userId ? camOff : p.cam_off)} place={stage.length === 3 && i === 2 ? "col-span-2" : ""} tag={i === 0 || (stage.length > 2 && i === 1) ? "top-24" : stage.length === 2 ? "top-2 sm:top-24" : "top-2"} onBlocked={blocked} />)}
        {!stage.length && <p className="self-center text-center text-sm text-white/70">Waiting for the host…</p>}
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/85 to-transparent" />

      <header className="relative z-10 grid gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2">
          <ProfileAvatar src={resolveAvatar(state.host.avatar_url)} name={state.host.username} className="size-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{state.title}</p>
            <p className="truncate text-xs text-white/75">@{state.host.username}</p>
          </div>
          <button type="button" aria-label={me.host ? "End live" : "Leave live"} className={round} onClick={() => (me.host ? setPanel("leave") : act.leave())}><X aria-hidden className="size-5" /></button>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-bold">
          <span className="rounded-full bg-[#e5173f] px-2 py-1">LIVE</span>
          <span className="rounded-full bg-black/50 px-2 py-1">{state.is_public ? "Public" : "Friends"}</span>
          <span className="flex items-center gap-1 rounded-full bg-black/50 px-2 py-1"><Eye aria-label="Watching" className="size-3" />{state.watching}</span>
        </div>
        {trouble && <p role="status" className="w-fit rounded-full bg-black/60 px-3 py-1.5 text-xs">{trouble}</p>}
        {me.muted && <p role="status" className="w-fit rounded-full bg-black/60 px-3 py-1.5 text-xs">The host muted you</p>}
      </header>

      {silenced.length > 0 && tapped !== silenced.length && (
        <button type="button" onClick={() => { silenced.forEach((v) => void v.play().catch(() => undefined)); setTapped(silenced.length); }} className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 rounded-full bg-white px-5 py-3 text-sm font-bold text-black">Tap for sound</button>
      )}
      <Floating total={state.hearts} />

      <div className="relative z-10 mt-auto grid grid-cols-1 gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <ul ref={chat} aria-label="Live chat" className={`mr-16 grid ${stage.length > 1 ? "max-h-28" : "max-h-44"} content-end gap-1.5 overflow-y-auto text-sm [overflow-anchor:none]`}>
          {state.chat.map((m) => <li key={m.id} className="w-fit max-w-full break-words rounded-2xl bg-black/45 px-3 py-1.5"><span className="font-bold text-white/75">{m.username}</span> {m.body}</li>)}
        </ul>
        <div className="flex flex-wrap gap-2">
          {me.host && <button type="button" onClick={() => setPanel("people")} className={`${pill} flex items-center gap-1.5 ${asking ? "bg-white text-black" : "bg-black/50"}`}><Users aria-hidden className="size-4" />{asking ? `${asking} ${asking === 1 ? "wants" : "want"} to join` : "People"}</button>}
          {!me.host && me.can_talk && me.role === "watching" && <>
            <button type="button" disabled={busy} onClick={() => act.ask(false)} className={`${pill} bg-white text-black`}>Ask to join</button>
            {!voice && <button type="button" disabled={busy} onClick={() => act.ask(true)} className={`${pill} bg-black/50`}>Join with camera off</button>}
          </>}
          {me.role === "asking" && <button type="button" disabled={busy} onClick={act.stopAsking} className={`${pill} bg-black/50`}>Waiting for the host. Cancel</button>}
          {me.role === "stage" && <>
            <button type="button" aria-pressed={quiet} aria-label={quiet ? "Unmute yourself" : "Mute yourself"} onClick={() => act.setQuiet(!quiet)} className={round}>{quiet ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}</button>
            {!voice && <button type="button" aria-pressed={!camOff} aria-label={camOff ? "Turn camera on" : "Turn camera off"} disabled={busy} onClick={() => act.setCamera(camOff)} className={round}>{camOff ? <VideoOff aria-hidden className="size-5" /> : <Video aria-hidden className="size-5" />}</button>}
            {!voice && !camOff && <button type="button" aria-label="Flip camera" onClick={act.flip} className={round}><RefreshCw aria-hidden className="size-5" /></button>}
            {!me.host && <button type="button" disabled={busy} onClick={act.stepOff} className={`${pill} bg-black/50`}>Step off</button>}
          </>}
          {!me.host && me.staff && <button type="button" disabled={busy} onClick={() => setPanel("leave")} className={`${pill} bg-[#e5173f]`}>End as moderator</button>}
        </div>
        <div className="flex items-center gap-2">
          {me.can_talk ? (
            <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); const body = text.trim(); if (!body || sending) return; setSending(true); void act.say(body).then((ok) => { if (ok) setText(""); }).finally(() => setSending(false)); }}>
              <input aria-label="Say something" maxLength={200} placeholder="Say something" enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)} className="h-11 min-w-0 flex-1 rounded-full border border-white/25 bg-black/40 px-4 text-base text-white placeholder:text-white/60" />
              {text.trim() && <button type="submit" disabled={sending} className={`${pill} bg-white text-black`}>{sending ? "…" : "Send"}</button>}
            </form>
          ) : <p className="min-w-0 flex-1 text-xs text-white/75">You're watching. Chat and joining are for members approved as 18+.</p>}
          {!me.host && <button type="button" aria-label="Report this live" onClick={() => setPanel("report")} className={round}><Flag aria-hidden className="size-5" /></button>}
          <button type="button" aria-label="Send a heart" onClick={act.heart} className={round}><Heart aria-hidden fill="currentColor" className="size-5 text-[#ff3b5c]" /></button>
        </div>
      </div>

      {panel && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/60 sm:items-center sm:justify-center" onClick={(e) => { if (e.target === e.currentTarget) setPanel(null); }}>
          <div role="dialog" aria-modal="true" aria-label={panel === "people" ? "People" : panel === "report" ? "Report this live" : "End this live"} className="grid max-h-[75dvh] w-full gap-4 overflow-y-auto rounded-t-2xl bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm sm:max-w-md sm:rounded-2xl">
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
            {panel === "people" && me.host && <>
              {!!asking && <section className="grid gap-3"><h2 className="font-bold">Want to join</h2>
                {state.asking!.map((p) => <div key={p.user_id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">@{p.username}</span><button type="button" disabled={busy || stage.length >= 4} onClick={() => act.answer(p.user_id, true)} className={`${pill} bg-white text-black`}>Let in</button><button type="button" disabled={busy} onClick={() => act.answer(p.user_id, false)} className={`${pill} bg-white/15`}>Not now</button></div>)}
                {stage.length >= 4 && <p className="text-white/75">Four people are on. Take someone off to let another in.</p>}
              </section>}
              <section className="grid gap-3"><h2 className="font-bold">On the live</h2>
                {stage.filter((p) => p.user_id !== userId).map((p) => <div key={p.id} className="grid gap-2"><span className="truncate">@{p.username}</span><div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => act.mute(p.user_id, !p.muted)} className={`${pill} bg-white/15`}>{p.muted ? "Unmute" : "Mute"}</button>
                  <button type="button" disabled={busy} onClick={() => act.takeOff(p.user_id)} className={`${pill} bg-white/15`}>Take off</button>
                  <Out onGo={(block) => act.remove(p.user_id, block)} busy={busy} />
                </div></div>)}
                {stage.length < 2 && <p className="text-white/75">Just you so far.</p>}
              </section>
              <section className="grid gap-3"><h2 className="font-bold">Watching</h2>
                {others.map((p) => <div key={p.user_id} className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 truncate">@{p.username}</span><Out onGo={(block) => act.remove(p.user_id, block)} busy={busy} /></div>)}
                {!others.length && <p className="text-white/75">Nobody yet. Your friends see your ring on their feed.</p>}
              </section>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}

function Out({ onGo, busy }: { onGo: (block: boolean) => void; busy: boolean }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" onClick={() => setSure(true)} className={`${pill} bg-white/15`}>Remove</button>;
  return <><button type="button" disabled={busy} onClick={() => onGo(false)} className={`${pill} bg-[#e5173f]`}>Remove from live</button><button type="button" disabled={busy} onClick={() => onGo(true)} className={`${pill} bg-[#e5173f]`}>Remove and block</button></>;
}
