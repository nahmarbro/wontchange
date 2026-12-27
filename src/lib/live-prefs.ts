import { useSyncExternalStore } from "react";

/** Voice and video choices. They stay on this device, because microphones and cameras belong to the device. */
export type LivePrefs = {
  mic: string; speaker: string; camera: string;
  /** Percent. The microphone can go up to 200. */
  micVolume: number; speakerVolume: number; soundVolume: number; /** The radio bot, just for you. */ radioVolume: number;
  echo: boolean; noise: boolean; autoGain: boolean; mirror: boolean;
  /** The iPhone app plays and sends a live's sound instead of the page. */ appSound: boolean;
  pushToTalk: boolean; talkKey: string;
  /** What's behind you: "off", "blur", "picture" (finds you by itself) or "green" (a real green screen). */
  background: string; blur: number; backdrop: string; keyColor: string; keyStrength: number; keySoft: number;
  /** How loud each person is for you, by user id. */
  people: Record<string, number>;
};
export const DEFAULT_PREFS: LivePrefs = { mic: "", speaker: "", camera: "", micVolume: 100, speakerVolume: 100, soundVolume: 60, radioVolume: 100, echo: true, noise: true, autoGain: true, mirror: true, appSound: false, pushToTalk: false, talkKey: "KeyV", background: "off", blur: 55, backdrop: "sunset", keyColor: "#00b140", keyStrength: 45, keySoft: 30, people: {} };

const KEY = "wc-voice-video";
let prefs: LivePrefs | null = null;
const watching = new Set<() => void>();

/** Keeps only saved values of the right type, so an old or broken save can't break a live. */
export function readPrefs(saved: string | null): LivePrefs {
  try {
    const raw = JSON.parse(saved ?? "{}") as Record<string, unknown>, next = { ...DEFAULT_PREFS } as Record<string, unknown>;
    for (const [k, v] of Object.entries(DEFAULT_PREFS)) {
      const got = raw?.[k];
      if (typeof got !== typeof v || got === null || Array.isArray(got)) continue;
      next[k] = typeof got === "number" ? Math.min(k === "micVolume" ? 200 : 100, Math.max(0, got)) : got;
    }
    next.people = Object.fromEntries(Object.entries(next.people as object).filter(([, n]) => typeof n === "number" && n >= 0 && n <= 100));
    return next as LivePrefs;
  } catch { return DEFAULT_PREFS; }
}
export function livePrefs(): LivePrefs {
  if (!prefs) { let saved: string | null = null; try { saved = localStorage.getItem(KEY); } catch { /* Private windows can refuse storage. */ } prefs = readPrefs(saved); }
  return prefs;
}
export function setLivePrefs(change: Partial<LivePrefs>) {
  prefs = { ...livePrefs(), ...change };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* Still works until the page closes. */ }
  watching.forEach((tell) => tell());
}
export const useLivePrefs = () => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, livePrefs, () => DEFAULT_PREFS);

export const onComputer = () => typeof navigator !== "undefined" && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
/** iPhones and iPads play every sound on a page at full volume, and can go silent when the mic opens without echo cancellation. */
export const onIphone = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const VOICE = ["mic", "speaker", "micVolume", "speakerVolume", "echo", "noise", "autoGain", "pushToTalk"] as const;
export const voiceChanged = (p: LivePrefs) => VOICE.some((k) => p[k] !== DEFAULT_PREFS[k]) || Object.values(p.people).some((v) => v !== 100);
export const resetVoice = () => setLivePrefs({ ...Object.fromEntries(VOICE.map((k) => [k, DEFAULT_PREFS[k]])), people: {} });
/** "KeyV" becomes "V". */
export const keyName = (code: string) => code.replace(/^(Key|Digit)/, "").replace(/^Backquote$/, "`").replace(/([a-z])([A-Z])/g, "$1 $2");
export const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
