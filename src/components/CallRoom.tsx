import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Mic, MicOff, Phone, PhoneOff, RefreshCw, Video, VideoOff } from "lucide-react";
import { toast } from "sonner";
import { keepPlaying, useSound } from "@/components/LiveRoomView";
import { ProfileAvatar } from "@/components/ProfileBits";
import { decline, pickUp, useCall } from "@/components/useCall";
import { backCamera, cameraOff, liveAvatar } from "@/components/useLiveRoom";
import { BackgroundError } from "@/lib/background";
import type { OpenCall } from "@/lib/call-dock";
import { clock, overText, type Ringing } from "@/lib/calls";
import { leaveLive, useLiveDock } from "@/lib/live-dock";
import { onComputer, useLivePrefs } from "@/lib/live-prefs";
import { ring } from "@/lib/ring";
import { watchTalking } from "@/lib/talking";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
// Above the chat, which covers the whole screen in some places.
const TOP = "z-[10001]";
const green = "bg-[#15803d]", red = "bg-[#d3143a]";

/** Somebody is calling. */
export function IncomingCall({ ringing, onDone }: { ringing: Ringing; onDone: () => void }) {
  const navigate = useNavigate();
  const inLive = !!useLiveDock().id;
  const [busy, setBusy] = useState(false);
  const { peer, video } = ringing;
  useEffect(() => ring("in"), []);
  const answer = async (withCamera: boolean) => {
    setBusy(true);
    // Only one thing can have the microphone at a time.
    if (inLive) { leaveLive(); void navigate({ to: "/messages" }); }
    try { await pickUp(ringing.id, peer, withCamera); onDone(); } catch (e) { problem(e); setBusy(false); }
  };
  const choice = (label: string, color: string, icon: ReactNode, act: () => void) => (
    <button type="button" disabled={busy} onClick={act} className="grid justify-items-center gap-1.5 text-xs font-bold disabled:opacity-50"><span className={`grid size-14 place-items-center rounded-full text-white ${color}`}>{icon}</span>{label}</button>
  );
  return (
    <section role="alertdialog" aria-label={`@${peer.username} is calling`} className={`dark fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] mx-auto max-w-sm rounded-3xl border border-white/15 bg-neutral-900 p-5 text-white shadow-2xl ${TOP}`}>
      <div className="flex items-center gap-3">
        <ProfileAvatar src={liveAvatar(peer.avatar_url)} name={peer.username} className="size-14 text-lg" />
        <div className="min-w-0"><h2 className="truncate text-lg font-bold">@{peer.username}</h2><p className="text-sm text-white/75">{video ? "Video call" : "Voice call"}</p></div>
      </div>
      {inLive && <p className="mt-3 text-sm text-white/75">Answering takes you out of the live.</p>}
      <div className="mt-5 flex justify-around">
        {choice("Decline", red, <PhoneOff aria-hidden className="size-6" />, () => { onDone(); void decline(ringing.id).catch(() => undefined); })}
        {choice(video ? "Camera off" : "Answer", green, <Phone aria-hidden className="size-6" />, () => void answer(false))}
        {video && choice("Camera on", green, <Video aria-hidden className="size-6" />, () => void answer(true))}
      </div>
    </section>
  );
}

function Picture({ stream, mirror = false, className }: { stream: MediaStream | null; mirror?: boolean; className: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.srcObject = stream;
    if (!stream) return;
    const play = () => { if (document.visibilityState === "visible") void node.play()?.catch(() => undefined); };
    play();
    document.addEventListener("visibilitychange", play);
    // A hot phone, or one in Low Power Mode, won't start a picture until there's a tap. Any tap will do.
    const tapped = () => { if (node.paused) play(); };
    window.addEventListener("click", tapped, true); window.addEventListener("touchend", tapped, true);
    const stop = keepPlaying(node, stream, play);
    return () => { document.removeEventListener("visibilitychange", play); window.removeEventListener("click", tapped, true); window.removeEventListener("touchend", tapped, true); stop(); };
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted className={`${className} ${mirror ? "-scale-x-100" : ""}`} />;
}

/** The call itself. Shrinks to a small bar so you can look around the app. The sound stays put either way. */
export function CallRoom({ call }: { call: OpenCall }) {
  const { state, over, mine, theirs, quiet, trouble, hangUp, setQuiet, setCamera, flip } = useCall(call);
  const [mini, setMini] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<HTMLAudioElement | null>(null);
  const { mirror } = useLivePrefs();
  const peer = state?.peer ?? call.peer, avatar = liveAvatar(peer.avatar_url), name = `@${peer.username.replace(/^@/, "")}`;
  const onBlocked = useCallback((node: HTMLAudioElement) => setBlocked(node), []);
  const sound = useSound(theirs, peer.id, onBlocked);
  const active = state?.status === "active", camOff = cameraOff(mine), seeThem = active && !!theirs && !state.peer.cam_off && !over;

  const waiting = !over && call.outgoing && state?.status !== "active";
  useEffect(() => (waiting ? ring("out") : undefined), [waiting]);

  // Counts between check-ins, starting from the database's own number.
  const [now, setNow] = useState(() => Date.now());
  const began = useRef<number | null>(null);
  if (active && state.seconds !== null && began.current === null) began.current = Date.now() - state.seconds * 1000;
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [active]);
  const time = clock(((began.current ? Math.max(now, began.current) : now) - (began.current ?? now)) / 1000);

  // Going into a live needs the microphone, so it ends the call.
  const live = useLiveDock().id, end = useRef(hangUp);
  end.current = hangUp;
  useEffect(() => { if (live) { toast("Your call ended because you joined a live."); end.current(); } }, [live]);

  const face = useRef<HTMLDivElement>(null), hush = !!state?.peer.quiet;
  useEffect(() => {
    if (!theirs || hush) return;
    return watchTalking(theirs, (level) => face.current?.style.setProperty("--talk", String(level)));
  }, [theirs, hush]);

  const status = over ? overText(over) : !active ? (call.outgoing ? "Calling…" : "Connecting…") : trouble ?? (state.peer.away ? "Their connection dropped. Waiting for them…" : !theirs ? "Connecting…" : time);
  const view = (job: () => Promise<void>, sorry: string) => { setBusy(true); void job().catch((e: unknown) => problem(e instanceof BackgroundError ? e : new Error(sorry))).finally(() => setBusy(false)); };
  const round = "grid size-14 shrink-0 place-items-center rounded-full disabled:opacity-40";
  const plain = `${round} bg-white/15 text-white`, picked = `${round} bg-white text-black`;

  return (
    <div role="dialog" aria-label={`Call with ${name}`} className={`dark fixed text-white ${TOP} ${mini ? "bottom-[calc(6.5rem+env(safe-area-inset-bottom))] right-3 flex max-w-[calc(100vw-1.5rem)] items-center gap-1 rounded-full border border-white/15 bg-neutral-900 p-1.5 shadow-2xl" : "inset-0 flex flex-col overflow-hidden bg-neutral-950"}`}>
      <audio ref={sound} autoPlay />
      {/* Stays in place when the call shrinks, so the picture never has to start over. */}
      <Picture stream={theirs} className={mini ? "hidden" : `absolute inset-0 size-full object-cover ${seeThem ? "" : "invisible"}`} />
      {mini ? <>
        <button type="button" onClick={() => setMini(false)} aria-label={`Back to your call with ${name}`} className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-full pr-2 text-left">
          <ProfileAvatar src={avatar} name={peer.username} className="size-10 text-sm" />
          <span className="min-w-0"><span className="block truncate text-sm font-bold">{name}</span><span className="block truncate text-xs text-white/75">{status}</span></span>
        </button>
        {!over && <>
          <button type="button" aria-pressed={quiet} aria-label={quiet ? "Unmute" : "Mute"} onClick={() => setQuiet(!quiet)} className={`grid size-11 shrink-0 place-items-center rounded-full ${quiet ? "bg-white text-black" : "bg-white/15"}`}>{quiet ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}</button>
          <button type="button" aria-label="Hang up" onClick={hangUp} className={`grid size-11 shrink-0 place-items-center rounded-full ${red}`}><PhoneOff aria-hidden className="size-5" /></button>
        </>}
      </> : <>
        {!seeThem && avatar && <img src={avatar} alt="" className="absolute inset-0 size-full scale-125 object-cover opacity-30 blur-3xl" />}
        <div className={`relative flex items-start gap-2 px-3 pb-8 pt-[max(0.75rem,env(safe-area-inset-top))] ${seeThem ? "bg-gradient-to-b from-black/70 to-transparent" : ""}`}>
          {!over && <button type="button" aria-label="Make the call small" onClick={() => setMini(true)} className="grid size-11 shrink-0 place-items-center rounded-full bg-black/40"><ChevronDown aria-hidden className="size-6" /></button>}
          {seeThem && <div className="min-w-0 pt-0.5"><h2 className="truncate font-bold">{name}</h2><p role="status" className="flex items-center gap-1.5 text-sm tabular-nums text-white/85">{hush && <MicOff aria-label="They're muted" className="size-3.5" />}{status}</p></div>}
        </div>
        <div className="relative grid min-h-0 flex-1 place-content-center justify-items-center gap-5 px-6 text-center">
          {!seeThem && <>
            <div ref={face} className="wc-live-talk relative rounded-full"><ProfileAvatar src={avatar} name={peer.username} className="relative size-32 border-2 border-white/80 text-4xl" /></div>
            <h2 className="max-w-full truncate font-display text-2xl font-extrabold">{name}</h2>
            <p role="status" className="flex items-center gap-1.5 tabular-nums text-white/80">{hush && !over && <MicOff aria-label="They're muted" className="size-4" />}{status}</p>
          </>}
          {blocked && !over && <button type="button" onClick={() => { void blocked.play().then(() => setBlocked(null), () => undefined); }} className="min-h-12 rounded-full bg-white px-6 text-sm font-bold text-black">Tap to hear them</button>}
        </div>
        {!camOff && !over && <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] h-40 w-28 overflow-hidden rounded-2xl border border-white/30 bg-black"><Picture stream={mine} mirror={mirror && !backCamera(mine)} className="size-full object-cover" /></div>}
        {!over && <div className={`relative flex justify-center gap-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 ${seeThem ? "bg-gradient-to-t from-black/70 to-transparent" : ""}`}>
          <button type="button" aria-pressed={quiet} aria-label={quiet ? "Unmute" : "Mute"} onClick={() => setQuiet(!quiet)} className={quiet ? picked : plain}>{quiet ? <MicOff aria-hidden className="size-6" /> : <Mic aria-hidden className="size-6" />}</button>
          <button type="button" aria-pressed={!camOff} disabled={busy} aria-label={camOff ? "Turn your camera on" : "Turn your camera off"} onClick={() => view(() => setCamera(camOff), "Couldn't turn your camera on. Check that your browser is allowed to use it.")} className={camOff ? plain : picked}>{camOff ? <VideoOff aria-hidden className="size-6" /> : <Video aria-hidden className="size-6" />}</button>
          {!camOff && !onComputer() && <button type="button" disabled={busy} aria-label="Switch cameras" onClick={() => view(flip, "Couldn't switch cameras.")} className={plain}><RefreshCw aria-hidden className="size-6" /></button>}
          <button type="button" aria-label="Hang up" onClick={hangUp} className={`${round} ${red}`}><PhoneOff aria-hidden className="size-6" /></button>
        </div>}
      </>}
    </div>
  );
}
