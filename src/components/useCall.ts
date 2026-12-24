import { useCallback, useEffect, useRef, useState } from "react";
import { backCamera, blankVideo, cameraOff, liveRpc, mic, openCamera, openLens, sendWhileClosing } from "@/components/useLiveRoom";
import { supabase } from "@/integrations/supabase/client";
import { realTrack } from "@/lib/background";
import { closeCall, onCall, openCall, type OpenCall } from "@/lib/call-dock";
import { finishCallReceiving, openCallSession, receiveCallTracks, sendCallTracks, stopCallReceiving } from "@/lib/calls.functions";
import type { CallBeat, CallOver, CallPeer, CallState } from "@/lib/calls";
import { inLive } from "@/lib/live-dock";
import { LiveMedia, within, type LiveApi } from "@/lib/live-media";
import { steadyTimer } from "@/lib/steady-timer";

const stop = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());
let busy = false;
/** Gets the microphone while they're tapping, so phones allow it, then rings or picks up. Lets go of it again if the call says no. */
async function begin(video: boolean, join: (copy: string) => Promise<{ id: string; peer: CallPeer; outgoing: boolean }>) {
  if (busy || onCall()) throw new Error("You're already on a call.");
  busy = true;
  let stream: MediaStream | null = null;
  try {
    stream = await openCamera(false, !video);
    const copy = crypto.randomUUID();
    openCall({ ...(await join(copy)), copy, stream });
  } catch (e) { if (stream) stop(stream); throw e; } finally { busy = false; }
}
export function placeCall(chatId: string, peer: CallPeer, video: boolean) {
  if (inLive()) return Promise.reject(new Error("Leave the live first, then call."));
  return begin(video, async (copy) => ({ id: (await liveRpc("wc87_call", { p_chat: chatId, p_video: video, p_copy: copy })) as string, peer, outgoing: true }));
}
export const pickUp = (id: string, peer: CallPeer, video: boolean) => begin(video, async (copy) => { await liveRpc("wc87_answer", { p_call: id, p_yes: true, p_copy: copy }); return { id, peer, outgoing: false }; });
export const decline = (id: string) => liveRpc("wc87_answer", { p_call: id, p_yes: false, p_copy: null });

const serverApi = (callId: string): LiveApi => ({
  open: () => openCallSession({ data: { callId } }),
  // A call never sends a shared screen's sound, so the kinds are always voice and camera.
  send: (sdp, tracks) => sendCallTracks({ data: { callId, sdp, tracks: tracks.map((t) => ({ mid: t.mid, kind: t.kind === "video" ? "video" as const : "audio" as const })) } }),
  receive: () => receiveCallTracks({ data: { callId } }),
  finish: (sdp) => finishCallReceiving({ data: { callId, sdp } }),
  stop: (mids) => stopCallReceiving({ data: { callId, mids } }),
});

/** Keeps one call going: checks in every few seconds, sends your voice and camera, and gets theirs. */
export function useCall({ id, copy, stream }: OpenCall) {
  const [state, setState] = useState<CallState | null>(null);
  const [over, setOver] = useState<CallOver | null>(null);
  const [mine, setMine] = useState(stream);
  const [theirs, setTheirs] = useState<MediaStream | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const camera = useRef(stream), media = useRef<LiveMedia | null>(null);
  const sending = useRef(false), quietRef = useRef(false), alive = useRef(true), heard = useRef(false);
  const wake = useRef<() => void>(() => {});

  const disconnect = useCallback(() => { media.current?.close(); media.current = null; sending.current = false; }, []);
  /** Lets go of everything. The screen says why for a moment. */
  const finish = useCallback((why: CallOver) => {
    if (!alive.current) return;
    alive.current = false; disconnect(); stop(camera.current); setOver(why);
  }, [disconnect]);

  /** Puts a different microphone or picture in the call without reconnecting. */
  const swap = useCallback(async (track: MediaStreamTrack) => {
    if (!alive.current) { track.stop(); return; }
    const now = camera.current, old = now.getTracks().filter((t) => t.kind === track.kind);
    camera.current = new MediaStream([...now.getTracks().filter((t) => t.kind !== track.kind), track]);
    if (track.kind === "audio") track.enabled = !quietRef.current;
    setMine(camera.current);
    old.forEach((t) => { if (t !== track) t.stop(); });
    await media.current?.replace(track);
    wake.current();
  }, []);

  const connect = useCallback(() => {
    if (media.current) return media.current;
    const next: LiveMedia = new LiveMedia(serverApi(id), {
      onStream: (_id, got) => { heard.current = !!got; setTheirs(got); },
      // Start over from scratch. The next check-in connects again.
      onLost: () => { if (media.current === next) { media.current = null; sending.current = false; next.close(); wake.current(); } },
    });
    next.crowd(2);
    media.current = next;
    return next;
  }, [id]);

  const sync = useCallback((s: CallState) => {
    // Nothing is sent, and nobody hears you, until the call is answered.
    if (s.status !== "active") return;
    const room = connect();
    if (!sending.current) {
      sending.current = true;
      const sent = camera.current.getTracks();
      room.send(new MediaStream(sent)).then(() => {
        for (const track of camera.current.getTracks()) if (!sent.includes(track)) void room.replace(track);
        if (alive.current) { setTrouble(null); wake.current(); }
      }, () => { if (alive.current && media.current === room) { disconnect(); setTrouble("Having trouble connecting. Trying again…"); } });
    }
    room.want([{ id: s.peer.id, key: s.peer.key }]);
  }, [connect, disconnect]);

  useEffect(() => {
    alive.current = true;
    const timer = steadyTimer();
    let working = false, again = false, misses = 0;
    const beat = async () => {
      if (working) again = true;
      if (working || !alive.current) return;
      working = true; again = false; timer.clear();
      const voice = camera.current.getAudioTracks()[0], view = camera.current.getVideoTracks()[0];
      let wait = 3000;
      try {
        const reply = (await within(liveRpc("wc87_beat", { p_call: id, p_copy: copy, p_quiet: quietRef.current || !!voice?.muted, p_cam_off: cameraOff(camera.current) || (!!view && realTrack(view).muted) }), 8000)) as CallBeat;
        if (!alive.current) return;
        misses = 0;
        if ("over" in reply) { finish(reply); return; }
        setTrouble((t) => (t?.startsWith("Your connection") ? null : t));
        setState(reply); sync(reply);
        // Quicker until you can hear each other.
        if (reply.status === "ringing") wait = 2000; else if (!heard.current) wait = 1000;
      } catch {
        if (++misses === 3) setTrouble("Your connection is weak. Trying to get back in…");
        // Out for over a minute: the other side has been told already.
        if (misses >= 25) finish({ over: "lost" });
      } finally {
        working = false;
        if (alive.current) timer.set(() => void beat(), again && !misses ? 100 : wait);
      }
    };
    wake.current = () => { if (working) again = true; else if (alive.current) timer.set(() => void beat(), 100); };
    // Picking up and hanging up show right away. The check-ins would get there too, just later.
    const channel = typeof supabase.channel === "function" ? supabase.channel(`call-${id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "wc87_calls", filter: `id=eq.${id}` }, () => wake.current()).subscribe() : null;

    // Back from another app: if the phone took the microphone or camera away, get it back.
    const lost = (t?: MediaStreamTrack) => !!t && (realTrack(t).readyState === "ended" || realTrack(t).muted);
    const recover = async () => {
      if (!alive.current || document.visibilityState !== "visible") return;
      if (lost(camera.current.getAudioTracks()[0])) { const track = (await navigator.mediaDevices.getUserMedia({ audio: mic() })).getAudioTracks()[0]; if (track) await swap(track); }
      if (alive.current && !cameraOff(camera.current) && lost(camera.current.getVideoTracks()[0])) { const track = await openLens(backCamera(camera.current) ? "environment" : "user"); if (track) await swap(track); }
    };
    let returning: ReturnType<typeof setTimeout> | undefined;
    const back = () => {
      wake.current();
      clearTimeout(returning);
      if (document.visibilityState === "visible") returning = setTimeout(() => { media.current?.check(); void recover().catch(() => setTrouble("Your mic stopped. Hang up and call again.")); }, 1200);
    };
    let token: string | undefined;
    void supabase.auth.getSession().then(({ data }) => { token = data.session?.access_token; }, () => undefined);
    const auth = supabase.auth.onAuthStateChange((_e, session) => { token = session?.access_token ?? token; }).data.subscription;
    // Closing the app hangs up. A page the phone only sets aside can come back.
    const closing = (e?: Event) => { if (alive.current && !(e as PageTransitionEvent | undefined)?.persisted) sendWhileClosing("wc87_hangup", { p_call: id, p_copy: copy }, token); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pagehide", closing); window.addEventListener("pageshow", back);
    void beat();
    let lock: { release(): Promise<void> } | undefined;
    void (navigator as Navigator & { wakeLock?: { request(kind: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen").then((l) => { if (alive.current) lock = l; else void l.release(); }, () => undefined);
    return () => {
      closing(); alive.current = false;
      auth.unsubscribe(); timer.end(); clearTimeout(returning);
      if (channel) void supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pagehide", closing); window.removeEventListener("pageshow", back);
      disconnect(); stop(camera.current); void lock?.release().catch(() => undefined);
    };
  }, [id, copy, sync, swap, finish, disconnect]);

  // Say how it ended for a moment, then get out of the way.
  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => closeCall(id), 2600);
    return () => clearTimeout(t);
  }, [over, id]);

  return {
    state, over, mine, theirs, quiet, trouble,
    hangUp: () => { void liveRpc("wc87_hangup", { p_call: id, p_copy: copy }).catch(() => undefined); finish({ over: state?.status === "active" ? "hungup" : "cancelled" }); },
    setQuiet: (on: boolean) => { quietRef.current = on; setQuiet(on); camera.current.getAudioTracks().forEach((t) => { t.enabled = !on; }); wake.current(); },
    setCamera: async (on: boolean) => {
      if (cameraOff(camera.current) !== on) return;
      if (!on) return swap(blankVideo());
      const track = await openLens("user");
      if (track) await swap(track);
    },
    flip: async () => {
      if (cameraOff(camera.current)) return;
      const facing = backCamera(camera.current) ? "user" : "environment";
      // Phones can only open one camera at a time.
      camera.current.getVideoTracks()[0]?.stop();
      const track = await openLens(facing);
      if (track) await swap(track);
    },
  };
}
