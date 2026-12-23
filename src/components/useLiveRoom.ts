import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { LiveMedia, type LiveApi } from "@/lib/live-media";
import { finishReceiving, openLiveSession, receiveLiveTracks, sendLiveTracks, stopReceiving } from "@/lib/live.functions";
import type { LiveBeat, LiveState } from "@/lib/live";

const BEAT = 3000;

export const liveAvatar = (path: string | null) => (!path || /^(https?:|data:|blob:)/.test(path) ? path : supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);

/** Runs a browser-callable live function and turns its errors into something to show. */
export async function liveRpc(fn: string, args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}

const serverApi = (liveId: string): LiveApi => ({
  open: () => openLiveSession({ data: { liveId } }),
  send: (sdp, tracks) => sendLiveTracks({ data: { liveId, sdp, tracks } }),
  receive: (personId) => receiveLiveTracks({ data: { liveId, personId } }),
  finish: (sdp) => finishReceiving({ data: { liveId, sdp } }),
  stop: (mids) => stopReceiving({ data: { liveId, mids } }),
});

const blanks = new WeakSet<MediaStreamTrack>();
/** A plain black picture sent while your camera is off. It keeps your place, so turning the camera back on never drops anyone. */
function blankVideo() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  let n = 0;
  const draw = () => { if (ctx) { ctx.fillStyle = n++ % 2 ? "#000" : "#020202"; ctx.fillRect(0, 0, 128, 128); } };
  draw();
  const track = canvas.captureStream(2).getVideoTracks()[0]!;
  const timer = setInterval(() => { if (track.readyState === "ended") clearInterval(timer); else draw(); }, 500);
  blanks.add(track);
  return track;
}
export const cameraOff = (stream: MediaStream | null) => { const track = stream?.getVideoTracks()[0]; return !track || blanks.has(track); };

const picture = (facing: "user" | "environment") => ({ facingMode: facing, width: { ideal: 640 }, height: { ideal: 640 }, frameRate: { ideal: 24, max: 30 } });

/** `off` starts with just your microphone. The phone's camera isn't touched until you turn it on. */
export async function openCamera(voice: boolean, off = false) {
  const stream = await openMedia(voice || off);
  if (!voice && off) stream.addTrack(blankVideo());
  return stream;
}
function openMedia(voice: boolean) {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new Error("This browser can't use the camera or microphone."));
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: voice ? false : picture("user"),
  }).catch((e: unknown) => {
    const name = e instanceof DOMException ? e.name : "";
    throw new Error(name === "NotAllowedError" ? `Allow your ${voice ? "microphone" : "camera and microphone"} in your phone's settings, then try again.` : name === "NotFoundError" ? "No camera or microphone found." : "Couldn't start your camera or microphone. Another app may be using it.");
  });
}

/** Keeps a live going: checks in every few seconds, connects to whoever is on camera, and sends yours when it's your turn. */
export function useLiveRoom(liveId: string, userId: string) {
  const [state, setState] = useState<LiveState | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [mine, setMine] = useState<MediaStream | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [checkNo, setCheckNo] = useState(0);
  const media = useRef<LiveMedia | null>(null);
  const camera = useRef<MediaStream | null>(null);
  const sending = useRef(false);
  const hearts = useRef(0);
  const quietRef = useRef(false);
  const latest = useRef<LiveState | null>(null);
  const alive = useRef(true);
  const wake = useRef<() => void>(() => {});

  const dropCamera = useCallback(() => {
    camera.current?.getTracks().forEach((t) => t.stop());
    camera.current = null; sending.current = false; setMine(null);
  }, []);
  const disconnect = useCallback(() => { media.current?.close(); media.current = null; sending.current = false; }, []);

  const connect = useCallback(() => {
    if (media.current) return media.current;
    const next: LiveMedia = new LiveMedia(serverApi(liveId), {
      onStream: (id, stream) => setStreams((all) => { const { [id]: _old, ...rest } = all; return stream ? { ...rest, [id]: stream } : rest; }),
      // Start over from scratch; the next check-in reconnects to everyone.
      onLost: () => { if (media.current === next) { media.current = null; sending.current = false; next.close(); wake.current(); } },
    });
    media.current = next;
    return next;
  }, [liveId]);

  const sync = useCallback((s: LiveState) => {
    const onStage = s.me.role === "stage";
    const others = s.stage.filter((p) => p.user_id !== userId);
    if (onStage && camera.current && !sending.current) {
      sending.current = true;
      const sent = camera.current, room = connect();
      room.send(sent).then(() => {
        // Turned the camera on or off, or flipped it, while still connecting: send the one they have now.
        const now = camera.current?.getVideoTracks()[0];
        if (now && camera.current !== sent) void room.replaceVideo(now);
        setTrouble(null); wake.current();
      }, () => {
        if (!alive.current) return;
        // Begin again on the next check-in instead of leaving a half-made connection behind.
        disconnect(); setTrouble("Having trouble connecting your camera. Trying again…");
      });
    }
    if (!onStage && sending.current) { disconnect(); dropCamera(); }
    // Asked, then turned down or timed out: let go of the camera.
    if (s.me.role === "watching" && camera.current && latest.current && latest.current.me.role !== "watching") dropCamera();
    if (others.some((p) => p.key) || media.current) connect().want(others);
  }, [connect, disconnect, dropCamera, userId]);

  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined, busy = false, misses = 0;
    const beat = async () => {
      if (busy || !alive.current) return;
      busy = true; clearTimeout(timer);
      const sent = hearts.current; hearts.current = 0;
      try {
        const reply = (await liveRpc("wc70_beat", { p_live: liveId, p_hearts: sent, p_quiet: quietRef.current, p_cam_off: camera.current ? cameraOff(camera.current) : null })) as LiveBeat;
        if (!alive.current) return;
        misses = 0;
        if ("over" in reply) { setOver(reply.over); alive.current = false; disconnect(); dropCamera(); return; }
        sync(reply);
        latest.current = reply; setState(reply);
        if (reply.check) setCheckNo((n) => n + 1);
      } catch {
        hearts.current += sent;
        if (++misses === 4) setTrouble("Your connection is weak. Trying to get back in…");
      } finally {
        busy = false;
        if (alive.current) { if (!misses) setTrouble((t) => (t?.startsWith("Your connection") ? null : t)); timer = setTimeout(() => void beat(), BEAT); }
      }
    };
    wake.current = () => { if (alive.current) { clearTimeout(timer); timer = setTimeout(() => void beat(), 150); } };
    const back = () => { if (document.visibilityState === "visible") wake.current(); };
    document.addEventListener("visibilitychange", back);
    void beat();
    // Keep the screen on while the live is open, where phones allow it.
    let lock: { release(): Promise<void> } | undefined;
    void (navigator as Navigator & { wakeLock?: { request(kind: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen").then((l) => { if (alive.current) lock = l; else void l.release(); }, () => undefined);
    return () => { alive.current = false; clearTimeout(timer); document.removeEventListener("visibilitychange", back); disconnect(); dropCamera(); void lock?.release().catch(() => undefined); };
  }, [liveId, sync, disconnect, dropCamera]);

  const takeCamera = useCallback((stream: MediaStream) => { camera.current = stream; sending.current = false; setMine(stream); quietRef.current = false; setQuiet(false); if (latest.current) sync(latest.current); }, [sync]);

  /** Puts a different picture in your stream without reconnecting. */
  const swap = async (track: MediaStreamTrack) => {
    if (!camera.current) { track.stop(); return; }
    camera.current.getVideoTracks().forEach((t) => t.stop());
    const stream = new MediaStream([...camera.current.getAudioTracks(), track]);
    camera.current = stream; setMine(stream);
    await media.current?.replaceVideo(track);
    wake.current();
  };

  return {
    state, over, streams, mine, quiet, trouble, checkNo,
    refresh: () => wake.current(),
    heart: () => { hearts.current += 1; },
    takeCamera, dropCamera,
    setQuiet: (on: boolean) => { quietRef.current = on; setQuiet(on); camera.current?.getAudioTracks().forEach((t) => { t.enabled = !on; }); wake.current(); },
    flip: async () => {
      const old = camera.current?.getVideoTracks()[0];
      if (!old || !camera.current || blanks.has(old)) return;
      const facing = old.getSettings().facingMode === "environment" ? "user" : "environment";
      // Phones can only open one camera at a time.
      old.stop();
      const next = await navigator.mediaDevices.getUserMedia({ video: picture(facing) })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: true }));
      const track = next.getVideoTracks()[0];
      if (track) await swap(track);
    },
    setCamera: async (on: boolean) => {
      if (!camera.current || cameraOff(camera.current) !== on) return;
      if (!on) return swap(blankVideo());
      const track = (await navigator.mediaDevices.getUserMedia({ video: picture("user") })).getVideoTracks()[0];
      if (track) await swap(track);
    },
  };
}
