import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { inHeadset, mayUseSound, NotATabError, shareOptions, tabOptions } from "@/lib/screen-share";
import { openEchoRemover, type EchoRemover } from "@/lib/echo-remover";
import { BackgroundError, dress, realTrack, redress } from "@/lib/background";
import { steadyTimer } from "@/lib/steady-timer";
import { LiveMedia, within, type LiveApi } from "@/lib/live-media";
import { livePrefs, onComputer, typing, useLivePrefs } from "@/lib/live-prefs";
import { AppVoice, beginAppVoice, usingAppVoice, wantsAppVoice } from "@/lib/app-voice";
import { VoiceMixer } from "@/lib/live-mixer";
import type { Playable } from "@/lib/live-sounds";
import { HeardSounds, soundChannel, type Heard } from "@/lib/live-heard";
import { playLiveSound } from "@/lib/custom-sounds.functions";
import { micOptions } from "@/components/DeviceSettings";
import { askVoice, canPhoneShare, phoneSendsSound, phoneSharing, setPhoneSound, startPhoneShare, stopPhoneShare } from "@/lib/native";
import { finishReceiving, openLiveSession, phoneShareTicket, receiveLiveTracks, sendLiveTracks, stopReceiving } from "@/lib/live.functions";
import type { LiveBeat, LiveState } from "@/lib/live";

const BEAT = 3000;
/** Something happened in the live: other people's phones check in now instead of at their next turn. At most once a second each. */
const NUDGE = "nudge", NUDGE_GAP = 1000;
/** Somebody sharing in movie mode says so when they start, and now and then for people who come in later. */
const MOVIE = "movie", MOVIE_EVERY = 20_000;

export const liveAvatar = (path: string | null) => (!path || /^(https?:|data:|blob:)/.test(path) ? path : supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);

/** Runs a browser-callable live function and turns its errors into something to show. */
export async function liveRpc(fn: string, args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}

/** `sound` is the app's own sound while it's up. The server keeps it when it can, and says so when it can't. */
const serverApi = (liveId: string, sound: () => string | null, soundGone: () => void): LiveApi => ({
  open: async () => { const pass = sound(), reply = await openLiveSession({ data: { liveId, ...(pass ? { pass } : {}) } }); if (pass && !reply?.kept) soundGone(); },
  send: (sdp, tracks) => sendLiveTracks({ data: { liveId, sdp, tracks } }),
  receive: (personId, kinds) => receiveLiveTracks({ data: { liveId, personId, ...(kinds ? { kinds } : {}), ...(usingAppVoice() ? { picture: true } : {}) } }),
  finish: (sdp) => finishReceiving({ data: { liveId, sdp } }),
  stop: (mids) => stopReceiving({ data: { liveId, mids } }),
});

const blanks = new WeakSet<MediaStreamTrack>();
/** A plain black picture sent while your camera is off. It keeps your place, so turning the camera back on never drops anyone. */
export function blankVideo() {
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
/** Stands in for the microphone while the iPhone app has the real one. It's never sent. */
function silentMic() {
  const track = new AudioContext().createMediaStreamDestination().stream.getAudioTracks()[0]!;
  blanks.add(track);
  return track;
}
export const cameraOff = (stream: MediaStream | null) => { const track = stream?.getVideoTracks()[0]; return !track || blanks.has(track); };

/** Tracks from the back camera. Only the selfie camera is shown to you like a mirror. */
const rear = new WeakSet<MediaStreamTrack>();
export const backCamera = (stream: MediaStream | null) => { const track = stream?.getVideoTracks()[0]; return !!track && rear.has(track); };

// While sharing, the mic must not send everybody's voices back from the speakers, whatever they chose in settings. In movie mode it must not pick up the movie either.
export const mic = (movie = false, sharing = false) => ({ ...micOptions(livePrefs()), ...(sharing ? { echoCancellation: true } : {}), ...(movie ? { echoCancellation: true, noiseSuppression: true, voiceIsolation: true } : {}) });
// The camera picked in settings stands in for the selfie camera.
const picture = (facing: "user" | "environment") => ({ ...(facing === "user" && livePrefs().camera ? { deviceId: { ideal: livePrefs().camera } } : { facingMode: facing }), width: { ideal: 640 }, height: { ideal: 640 }, frameRate: { ideal: 24, max: 30 } });

export async function openLens(facing: "user" | "environment") {
  const stream = await navigator.mediaDevices.getUserMedia({ video: picture(facing) }).catch(() => navigator.mediaDevices.getUserMedia({ video: true }));
  const plain = stream.getVideoTracks()[0], got = plain?.getSettings().facingMode;
  const track = plain && await dress(plain);
  // Go by the camera we really got: a laptop asked for its back camera still opens the front one.
  if (track && (got ? got === "environment" : facing === "environment" && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent))) rear.add(track);
  return track;
}

/** `off` starts with just your microphone. The phone's camera isn't touched until you turn it on. */
export async function openCamera(voice: boolean, off = false) {
  const stream = await openMedia(voice || off), plain = stream.getVideoTracks()[0];
  if (plain) {
    const track = await dress(plain).catch((e: unknown) => { stream.getTracks().forEach((t) => t.stop()); throw e; });
    if (track !== plain) { stream.removeTrack(plain); stream.addTrack(track); }
  }
  if (!voice && off) stream.addTrack(blankVideo());
  return stream;
}
/** The same for a live, where the iPhone app may keep the microphone to itself. */
export async function openLiveCamera(voice: boolean, off = false) {
  if (!wantsAppVoice()) return openCamera(voice, off);
  if (!(await askVoice<boolean>("Allow"))) throw new Error("Allow the microphone for Wontchange in your phone's settings, then try again.");
  const view = voice ? null : off ? blankVideo() : await openLens("user").catch((e: unknown) => { throw e instanceof BackgroundError ? e : new Error("Allow the camera for Wontchange in your phone's settings, then try again."); });
  return new MediaStream([silentMic(), ...(view ? [view] : [])]);
}
function openMedia(voice: boolean) {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new Error("This browser can't use the camera or microphone."));
  return navigator.mediaDevices.getUserMedia({ audio: mic(), video: voice ? false : picture("user") }).catch((e: unknown) => {
    const name = e instanceof DOMException ? e.name : "";
    throw new Error(name === "NotAllowedError" ? `Allow your ${voice ? "microphone" : "camera and microphone"} in your phone's settings, then try again.` : name === "NotFoundError" ? "No camera or microphone found." : "Couldn't start your camera or microphone. Another app may be using it.");
  });
}

/** Says goodbye while the page is closing. An ordinary request would be cut off, so the browser is asked to finish this one by itself. */
export function sendWhileClosing(fn: string, args: Record<string, unknown>, token: string | undefined) {
  const { supabaseUrl, supabaseKey } = supabase as unknown as { supabaseUrl: string; supabaseKey: string };
  if (!token) return;
  void fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, { method: "POST", keepalive: true, headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(args) }).catch(() => undefined);
}
// If it doesn't get through, going quiet for 15 seconds does the same.
const goodbye = (liveId: string, token: string | undefined, gone: boolean, copy: string) => sendWhileClosing("wc70_leave", { p_live: liveId, p_gone: gone, p_copy: copy }, token);

/** Phones can watch a shared screen but can't send theirs: their browsers either lack this or always refuse. */
export const canShareScreen = () => typeof navigator !== "undefined" && !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

type Screen = { video: MediaStreamTrack; tracks: MediaStreamTrack[]; source: MediaStreamAudioSourceNode | null; remover?: EchoRemover };
/** A silent sound track that goes out from the start on computers. A shared screen's sound is plugged into it, so nobody has to reconnect. */
type Slot = { ctx: AudioContext; gain: GainNode; track: MediaStreamTrack };
function openSlot(): Slot | null {
  if (!canShareScreen() || typeof AudioContext === "undefined") return null;
  const ctx = new AudioContext(), gain = ctx.createGain(), out = ctx.createMediaStreamDestination();
  gain.connect(out);
  void ctx.resume().catch(() => undefined);
  return { ctx, gain, track: out.stream.getAudioTracks()[0]! };
}

/** Keeps a live going: checks in every few seconds, connects to whoever is on, and sends yours when it's your turn. */
export function useLiveRoom(liveId: string, userId: string) {
  const [state, setState] = useState<LiveState | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [sounds, setSounds] = useState<Record<string, MediaStream>>({});
  const [mine, setMine] = useState<MediaStream | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [movie, setMovie] = useState(false);
  const movieRef = useRef(false);
  /** On a headset, whether everybody's voices are being taken out of your shared sound. Null when there's nothing to take out. */
  const [cleaning, setCleaning] = useState<boolean | null>(null);
  /** Who is showing everybody a movie. */
  const [movieBy, setMovieBy] = useState<string | null>(null);
  const sayMovie = useRef<() => void>(() => {});
  const [shareSound, setShareSound] = useState<"on" | "muted" | "none">("none");
  const slot = useRef<Slot | null>(null);
  const shareMuted = useRef({ me: false, host: false });
  const [trouble, setTrouble] = useState<string | null>(null);
  const [checkNo, setCheckNo] = useState(0);
  const media = useRef<LiveMedia | null>(null);
  const camera = useRef<MediaStream | null>(null);
  const screen = useRef<Screen | null>(null);
  /** The iPhone app is sending the whole phone's screen. That goes out by itself, so nothing here is swapped. */
  const phone = useRef(false);
  const sending = useRef(false);
  const hearts = useRef(0);
  const quietRef = useRef(false);
  const talking = useRef(false);
  const mixer = useRef<VoiceMixer | null>(null);
  /** The app's own sound, when they turned that on. Settled once, when joining. */
  const [app] = useState(wantsAppVoice);
  const voice = useRef<AppVoice | null>(null);
  /** Your picture is out (or there's none to send), so the app's sound can follow. */
  const pictureUp = useRef(false);
  const unheard = useRef(0);
  const prefs = useLivePrefs();
  const latest = useRef<LiveState | null>(null);
  const alive = useRef(true);
  const wake = useRef<() => void>(() => {});
  const nudge = useRef<() => void>(() => {});
  // The same account can have the live open twice, like an old tab left behind. The last one opened keeps it, and only that one can speak for you.
  const [copy] = useState(() => crypto.randomUUID());

  const tune = useCallback(() => { if (slot.current) slot.current.gain.gain.value = shareMuted.current.me || shareMuted.current.host ? 0 : 1; }, []);
  const endScreen = useCallback(() => {
    const s = screen.current;
    if (!s) return;
    screen.current = null; setSharing(false); movieRef.current = false; setMovie(false);
    s.video.onended = null;
    s.tracks.forEach((t) => t.stop());
    s.source?.disconnect(); s.remover?.close(); setCleaning(null);
    setShareSound("none");
  }, []);
  const dropCamera = useCallback(() => {
    endScreen();
    camera.current?.getTracks().forEach((t) => t.stop());
    camera.current = null; sending.current = false; setMine(null);
  }, [endScreen]);
  const hush = useCallback(() => { voice.current?.close(); voice.current = null; unheard.current = 0; }, []);
  /** Just the page's own connection. The app's sound carries on. */
  const unplug = useCallback(() => { media.current?.close(); media.current = null; sending.current = false; pictureUp.current = false; }, []);
  const disconnect = useCallback(() => { unplug(); hush(); }, [unplug, hush]);

  /** Your mic is on unless you muted it, or push to talk is on and the key is up. */
  const gate = useCallback(() => {
    const open = !quietRef.current && (!(livePrefs().pushToTalk && onComputer()) || talking.current);
    camera.current?.getAudioTracks().forEach((t) => { t.enabled = open; });
    voice.current?.mic(open, livePrefs().micVolume);
  }, []);
  /** Sends your voice: the plain microphone, or a mix when the soundboard or the volume needs one. */
  const sendVoice = useCallback(() => {
    if (app) { gate(); return; }
    const track = camera.current?.getAudioTracks()[0];
    if (track && media.current) void media.current.replace(mixer.current?.track(track) ?? track).catch(() => undefined);
  }, [app, gate]);

  /** Puts a different picture or microphone in your stream without reconnecting. */
  const swap = useCallback(async (track: MediaStreamTrack) => {
    const now = camera.current;
    if (!now) { track.stop(); return; }
    const old = now.getTracks().filter((t) => t.kind === track.kind);
    const stream = new MediaStream([...now.getTracks().filter((t) => t.kind !== track.kind), track]);
    camera.current = stream; setMine(stream);
    old.forEach((t) => { if (t !== track) t.stop(); });
    if (track.kind === "audio") { gate(); sendVoice(); } else await media.current?.replace(track, track === screen.current?.video);
    wake.current();
  }, [gate, sendVoice]);

  const stopShare = useCallback(async () => {
    if (!screen.current) return;
    endScreen();
    await swap(blankVideo());
  }, [endScreen, swap]);

  const connect = useCallback(() => {
    if (media.current) return media.current;
    const next: LiveMedia = new LiveMedia(serverApi(liveId, () => voice.current?.pass ?? null, () => { hush(); wake.current(); }), {
      onStream: (id, stream, sound) => {
        const put = (value: MediaStream | null | undefined) => (all: Record<string, MediaStream>) => { const { [id]: _old, ...rest } = all; return value ? { ...rest, [id]: value } : rest; };
        setStreams(put(stream)); setSounds(put(sound));
      },
      // Start over from scratch; the next check-in reconnects to everyone. Sound the app runs itself isn't touched, so coming back doesn't cut anybody off.
      onLost: () => { if (media.current === next) { unplug(); wake.current(); } },
    });
    media.current = next;
    return next;
  }, [liveId, hush, unplug]);
  const speak = useCallback(() => {
    return voice.current ??= new AppVoice(liveId, () => connect().open(), () => { hush(); wake.current(); });
  }, [connect, hush, liveId]);
  /** Sends your voice through the app, once your picture is out. */
  const sayIt = useCallback(() => {
    const mine = speak();
    if (mine.started) return;
    mine.started = true; gate();
    mine.send().then(() => { setTrouble(null); wake.current(); }, () => {
      if (!alive.current || voice.current !== mine) return;
      hush(); setTrouble("Having trouble connecting you. Trying again…"); wake.current();
    });
  }, [speak, gate, hush]);

  const sync = useCallback((s: LiveState) => {
    const onStage = s.me.role === "stage";
    const others = s.stage.filter((p) => p.user_id !== userId);
    media.current?.crowd(s.stage.length);
    if (onStage && camera.current && !sending.current) {
      sending.current = true;
      const outgoing = () => camera.current?.getTracks() ?? [];
      if (!s.voice) slot.current ??= openSlot();
      const sent = outgoing(), room = connect();
      room.crowd(s.stage.length);
      const view = sent.filter((t) => t.kind === "video");
      (app ? (s.voice ? room.open() : room.send(new MediaStream(view))) : room.send(new MediaStream(s.voice ? sent.filter((t) => t.kind === "audio") : sent), s.voice ? null : slot.current?.track)).then(() => {
        // Changed camera or microphone while still connecting: send the one they have now.
        for (const track of outgoing()) if (app && track.kind === "audio") continue; else if (!sent.includes(track) || track === screen.current?.video) void room.replace(track, track === screen.current?.video);
        if (media.current === room) { pictureUp.current = true; if (app) sayIt(); }
        sendVoice(); setTrouble(null); wake.current();
      }, () => {
        if (!alive.current || (media.current && media.current !== room)) return;
        // Begin again on the next check-in instead of leaving a half-made connection behind.
        unplug(); setTrouble("Having trouble connecting you. Trying again…");
      });
    }
    if (!onStage && (sending.current || voice.current?.started)) { disconnect(); dropCamera(); }
    if (app && onStage && camera.current && pictureUp.current) {
      sayIt();
      // The app says your voice is out, but it isn't on the list everybody goes by. Send it again.
      const listed = s.stage.find((p) => p.user_id === userId)?.parts;
      unheard.current = voice.current?.sent && listed && !listed.audio ? unheard.current + 1 : 0;
      if (unheard.current >= 3) hush();
    }
    // Asked, then turned down or timed out: let go of the camera.
    if (s.me.role === "watching" && camera.current && latest.current && latest.current.me.role !== "watching") dropCamera();
    // The host's rules for your screen.
    const own = s.stage.find((p) => p.user_id === userId);
    shareMuted.current.host = !!own?.share_muted; tune();
    if (screen.current && (own?.share_off || (!s.allow.share && !s.me.host))) { setTrouble("The host stopped your screen share."); setTimeout(() => setTrouble((t) => (t?.startsWith("The host") ? null : t)), 6000); void stopShare(); }
    if (others.some((p) => p.key) || media.current) {
      // With the app's own sound, the page only looks after pictures, and each side only hears about its own half.
      connect().want(!app ? others : others.map((p) => (p.parts ? { id: p.id, key: p.key, parts: p.parts.video ? { video: p.parts.video } : {} } : p)));
      if (app) speak().want(others.map((p) => (p.parts ? { id: p.id, key: [p.parts.audio, p.parts.screen].filter(Boolean).join(" ") || null } : p)));
    }
  }, [app, connect, disconnect, dropCamera, hush, sayIt, sendVoice, speak, stopShare, tune, unplug, userId]);

  useEffect(() => {
    alive.current = true; beginAppVoice(app);
    const mix = mixer.current = new VoiceMixer(sendVoice);
    const timer = steadyTimer();
    let busy = false, again = false, misses = 0, last = 0;
    let claimed = false;
    const beat = async () => {
      if (busy) again = true;
      if (busy || !alive.current) return;
      busy = true; again = false; last = Date.now(); timer.clear();
      const sent = hearts.current; hearts.current = 0;
      const mic = camera.current?.getAudioTracks()[0], view = camera.current?.getVideoTracks()[0];
      try {
        // A phone in the background pauses the camera, and sometimes the microphone. Tell people instead of freezing.
        const reply = (await within(liveRpc("wc70_beat", {
          p_live: liveId, p_hearts: sent, p_quiet: quietRef.current || (!app && !!mic?.muted), p_screen: !!screen.current || phone.current,
          p_cam_off: camera.current ? !screen.current && !phone.current && (cameraOff(camera.current) || (!!view && realTrack(view).muted)) : null,
          p_copy: copy, p_claim: !claimed,
        }), 8000)) as LiveBeat;
        if (!alive.current) return;
        misses = 0;
        if (!("over" in reply)) reply.extras ??= { slow: 0, pinned: null, vote: null };
        if ("over" in reply) { setMoved(!!reply.moved); setOver(reply.over); alive.current = false; disconnect(); dropCamera(); return; }
        claimed = true;
        // An older version of the app took it. Let go quietly.
        if (reply.extras.copy && reply.extras.copy !== copy) { setMoved(true); setOver("You opened this live somewhere else."); alive.current = false; disconnect(); dropCamera(); return; }
        if (!alive.current) return;
        sync(reply);
        latest.current = reply; setState(reply);
        if (reply.check) setCheckNo((n) => n + 1);
      } catch {
        hearts.current += sent;
        if (++misses === 4) setTrouble("Your connection is weak. Trying to get back in…");
      } finally {
        busy = false;
        if (alive.current) { if (!misses) setTrouble((t) => (t?.startsWith("Your connection") ? null : t)); timer.set(() => void beat(), again && !misses ? 100 : BEAT); }
      }
    };
    wake.current = () => { if (busy) again = true; else if (alive.current) timer.set(() => void beat(), 150); };
    let joined = false, forgetting: ReturnType<typeof setTimeout> | undefined;
    const channel = typeof supabase.channel === "function" ? supabase.channel(`live-${liveId}`) : null;
    channel?.on("broadcast", { event: NUDGE }, () => { if (busy) again = true; else if (alive.current) timer.set(() => void beat(), Math.max(100, last + NUDGE_GAP - Date.now())); })
      .on("broadcast", { event: MOVIE }, ({ payload }: { payload?: { by?: string; on?: boolean } }) => {
        const by = payload?.by;
        if (!by) return;
        clearTimeout(forgetting);
        setMovieBy((was) => (payload.on ? by : was === by ? null : was));
        if (payload.on) forgetting = setTimeout(() => setMovieBy(null), MOVIE_EVERY * 2.5);
      })
      .subscribe((status) => { joined = status === "SUBSCRIBED"; });
    sayMovie.current = () => { if (joined) void channel?.send({ type: "broadcast", event: MOVIE, payload: { by: userId, on: !!screen.current && movieRef.current } }); };
    const reminding = setInterval(() => { if (screen.current && movieRef.current) sayMovie.current(); }, MOVIE_EVERY);
    nudge.current = () => { wake.current(); if (joined) void channel?.send({ type: "broadcast", event: NUDGE, payload: {} }); };
    // Back from another app: if the phone took the microphone or camera away, get it back.
    const recover = async () => {
      const now = camera.current;
      if (!now || document.visibilityState !== "visible") return;
      const lost = (t?: MediaStreamTrack) => !!t && !blanks.has(t) && t !== screen.current?.video && (realTrack(t).readyState === "ended" || realTrack(t).muted);
      if (lost(now.getAudioTracks()[0])) {
        const track = (await navigator.mediaDevices.getUserMedia({ audio: mic(movieRef.current, !!screen.current) })).getAudioTracks()[0];
        if (track) await swap(track);
      }
      if (lost(camera.current?.getVideoTracks()[0])) {
        const track = await openLens(backCamera(camera.current) ? "environment" : "user");
        if (track) await swap(track);
      }
    };
    let returning: ReturnType<typeof setTimeout> | undefined, checking: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      wake.current();
      clearTimeout(returning); clearTimeout(checking);
      if (document.visibilityState === "visible") checking = setTimeout(() => media.current?.check(), 3000);
      if (document.visibilityState === "visible") returning = setTimeout(() => void recover().catch(() => setTrouble("Your mic stopped. Tap the mic button twice, or leave and come back.")), 1200);
    };
    document.addEventListener("visibilitychange", moved);
    // Closing the app takes you off the live right then. Everybody else stays.
    let token: string | undefined;
    void supabase.auth.getSession().then(({ data }) => { token = data.session?.access_token; }, () => undefined);
    const auth = supabase.auth.onAuthStateChange((_e, session) => { token = session?.access_token; }).data.subscription;
    // A page the phone is only setting aside can come back, so its spot is kept.
    const closing = (e?: Event) => { if (alive.current) goodbye(liveId, token, !(e as PageTransitionEvent | undefined)?.persisted, copy); };
    // Looking at another app doesn't say goodbye: a quick look used to make everybody lose you and connect again. 15 quiet seconds still hides you.
    const back = () => wake.current();
    window.addEventListener("pagehide", closing); window.addEventListener("pageshow", back);
    void beat();
    // Keep the screen on while the live is open, where phones allow it.
    let lock: { release(): Promise<void> } | undefined;
    void (navigator as Navigator & { wakeLock?: { request(kind: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen").then((l) => { if (alive.current) lock = l; else void l.release(); }, () => undefined);
    return () => { clearInterval(reminding); clearTimeout(forgetting); closing(); auth.unsubscribe(); window.removeEventListener("pagehide", closing); window.removeEventListener("pageshow", back); if (channel) void supabase.removeChannel(channel); alive.current = false; timer.end(); clearTimeout(returning); clearTimeout(checking); document.removeEventListener("visibilitychange", moved); disconnect(); dropCamera(); mix.close(); void slot.current?.ctx.close().catch(() => undefined); slot.current = null; beginAppVoice(false); void lock?.release().catch(() => undefined); };
  }, [app, liveId, userId, copy, sync, swap, sendVoice, disconnect, dropCamera]);

  // Soundboard sounds from people whose iPhone app has their microphone. Everybody's own phone plays them.
  useEffect(() => {
    if (typeof supabase.channel !== "function") return;
    const heard = new HeardSounds(userId);
    const channel = supabase.channel(soundChannel(liveId), { config: { private: true } });
    channel.on("broadcast", { event: "sound" }, ({ payload }: { payload?: Heard }) => {
      // Only from somebody you can see up there.
      if (payload && latest.current?.stage.some((p) => p.user_id === payload.by)) void heard.hear(payload).catch(() => undefined);
    }).subscribe();
    return () => { void supabase.removeChannel(channel); heard.close(); };
  }, [liveId, userId]);

  // It starts and stops from Apple's own controls, so ask the phone how it's going.
  useEffect(() => {
    if (!canPhoneShare()) return;
    const look = () => void phoneSharing().then((on) => { if (!alive.current || on === phone.current) return; phone.current = on; setSharing(on); setShareSound(on && phoneSendsSound() ? "on" : "none"); wake.current(); }, () => undefined);
    look();
    const timer = setInterval(look, 1500);
    return () => clearInterval(timer);
  }, []);

  // Settings changed during the live take effect right away. The first run is just the starting values.
  const changedBackground = prefs.background !== "off";
  const { mic: micId, camera: cameraId, echo, noise, autoGain, micVolume, pushToTalk, talkKey } = prefs;
  const noEcho = echo || sharing;
  const voicesNow = useRef(streams);
  useEffect(() => { voicesNow.current = streams; screen.current?.remover?.hear(streams); }, [streams]);
  const first = useRef(true), usedCamera = useRef(cameraId);
  useEffect(() => {
    if (app || first.current || !camera.current) return;
    let on = true;
    navigator.mediaDevices.getUserMedia({ audio: mic(movieRef.current, !!screen.current) }).then((s) => { const track = s.getAudioTracks()[0]; if (track && on && camera.current) return swap(track); s.getTracks().forEach((t) => t.stop()); }).catch(() => setTrouble("Couldn't switch microphones. Pick another one in Settings."));
    return () => { on = false; };
  }, [app, micId, noEcho, noise, autoGain, movie, swap]);
  useEffect(() => {
    if (first.current || !camera.current || screen.current || cameraOff(camera.current)) return;
    let on = true;
    const now = camera.current.getVideoTracks()[0], back = backCamera(camera.current), same = usedCamera.current === cameraId;
    usedCamera.current = cameraId;
    (same && now && realTrack(now).readyState === "live" ? redress(now).then((track) => { if (back) rear.add(track); return track; }) : openLens(back ? "environment" : "user")).then((track) => { if (track && on && camera.current && !screen.current && !cameraOff(camera.current)) return swap(track); track?.stop(); }).catch((e: unknown) => { if (on) setTrouble(e instanceof BackgroundError ? e.message : "Couldn't switch cameras. Pick another one in Settings."); });
    return () => { on = false; };
  }, [cameraId, changedBackground, swap]);
  useEffect(() => { first.current = false; }, []);
  useEffect(sendVoice, [micVolume, sendVoice]);
  useEffect(() => {
    talking.current = false; gate();
    if (!pushToTalk || !onComputer()) return;
    const set = (on: boolean) => { if (talking.current !== on) { talking.current = on; gate(); } };
    const down = (e: KeyboardEvent) => { if (e.code !== talkKey || e.repeat || typing(e.target)) return; e.preventDefault(); set(true); };
    const up = (e: KeyboardEvent) => { if (e.code === talkKey) set(false); }, away = () => set(false);
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", away);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", away); };
  }, [pushToTalk, talkKey, gate]);

  const takeCamera = useCallback((stream: MediaStream) => { camera.current = stream; sending.current = false; setMine(stream); quietRef.current = false; setQuiet(false); gate(); if (latest.current) sync(latest.current); }, [gate, sync]);

  return {
    state, over, moved, streams, sounds, mine, quiet, sharing, movie, movieBy, cleaning, shareSound, trouble, checkNo,
    /** Mutes just the sound of your screen, for everybody. Your voice keeps going. */
    setShareSound: (on: boolean) => {
      if (phone.current) { void setPhoneSound(on).then(() => setShareSound((s) => (s === "none" ? s : on ? "on" : "muted")), () => setTrouble("Couldn't change your phone's sound. Try again.")); return; }
      shareMuted.current.me = !on; tune(); setShareSound((s) => (s === "none" ? s : on ? "on" : "muted"));
    },
    setCleaning: (on: boolean) => { screen.current?.remover?.set(on); setCleaning((was) => (was === null ? was : on)); },
    refresh: useCallback(() => wake.current(), []),
    /** Checks in now, and has everybody else do the same. */
    nudge: useCallback(() => nudge.current(), []),
    /** Gives back a spot on the panel that has nothing to send. */
    giveUpSpot: useCallback(() => liveRpc("wc70_leave", { p_live: liveId, p_gone: true, p_copy: copy }).then(() => wake.current(), () => undefined), [liveId, copy]),
    heart: () => { hearts.current += 1; },
    takeCamera, dropCamera,
    setQuiet: (on: boolean) => { quietRef.current = on; setQuiet(on); gate(); wake.current(); },
    playSound: (id: Playable): Promise<unknown> => app ? playLiveSound({ data: { liveId, sound: typeof id === "string" ? id : id.id, loud: livePrefs().soundVolume / 100 } }) : mixer.current?.play(id) ?? Promise.resolve(),
    stopSound: () => { if (app) void playLiveSound({ data: { liveId, sound: null, loud: 0 } }).catch(() => undefined); else mixer.current?.stop(); },
    /** Where the DJ booth plugs in. */
    musicLine: useCallback(() => (app ? null : mixer.current?.line() ?? null), [app]),
    flip: async () => {
      const old = camera.current?.getVideoTracks()[0];
      if (!old || blanks.has(old) || screen.current) return;
      const facing = rear.has(old) ? "user" : "environment";
      // Phones can only open one camera at a time.
      old.stop();
      const track = await openLens(facing);
      if (track) await swap(track);
    },
    setCamera: async (on: boolean) => {
      if (!camera.current) return;
      if (phone.current) await stopPhoneShare();
      if (screen.current) await stopShare();
      if (cameraOff(camera.current) !== on) return;
      if (!on) return swap(blankVideo());
      const track = await openLens("user");
      if (track) await swap(track);
    },
    setSharing: async (on: boolean, movieMode = false, tab = false) => {
      if (canPhoneShare()) {
        if (!on) { await stopPhoneShare(); return; }
        const { ticket } = await phoneShareTicket({ data: { liveId } });
        await startPhoneShare(ticket);
        return;
      }
      if (!on) return stopShare();
      if (!camera.current || screen.current) return;
      void slot.current?.ctx.resume().catch(() => undefined);
      const shown = await navigator.mediaDevices.getDisplayMedia((tab ? tabOptions() : shareOptions(movieMode)) as DisplayMediaStreamOptions);
      const video = shown.getVideoTracks()[0], surface = video?.getSettings().displaySurface, all = shown.getAudioTracks(), kept = (all[0]?.getSettings() as { restrictOwnAudio?: boolean } | undefined)?.restrictOwnAudio, sound = mayUseSound(surface, kept) ? all : [];
      if (tab && surface && surface !== "browser") { shown.getTracks().forEach((t) => t.stop()); throw new NotATabError(); }
      if (!sound.length) all.forEach((t) => t.stop());
      if (!video || !camera.current) { shown.getTracks().forEach((t) => t.stop()); return; }
      // With sound it's most likely a video or a game, so keep it smooth. Without, keep words sharp.
      video.contentHint = sound.length || movieMode ? "motion" : "detail";
      const source = sound.length && slot.current ? slot.current.ctx.createMediaStreamSource(new MediaStream(sound)) : null;
      source?.connect(slot.current!.gain);
      shareMuted.current.me = false; tune();
      setShareSound(source ? "on" : "none");
      const next: Screen = { video, tracks: shown.getTracks(), source };
      // The browser's own "Stop sharing" button.
      video.onended = () => void stopShare();
      screen.current = next; setSharing(true); movieRef.current = movieMode; setMovie(movieMode); sayMovie.current();
      // The sound goes out right away, and through the echo remover as soon as that's ready. Without it, it just stays as it was.
      const from = slot.current;
      if (source && from && inHeadset() && surface !== "browser") void openEchoRemover(from.ctx).then((remover) => {
        if (screen.current !== next) { remover.close(); return; }
        next.remover = remover; remover.hear(voicesNow.current);
        source.disconnect(); source.connect(remover.input); remover.output.connect(from.gain);
        setCleaning(true);
      }).catch(() => undefined);
      await swap(video);
    },
  };
}
