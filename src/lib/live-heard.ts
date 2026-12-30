import { livePrefs } from "./live-prefs";
import { inPhoneApp } from "./native";
import { getSound, SOUNDS, type Playable, type SoundId } from "./live-sounds";

/** What the database tells everybody in a live to play. Without a sound, it means that person stopped theirs. */
export type Heard = { by?: string; sound?: string | null; url?: string | null; loud?: number };
export const soundChannel = (liveId: string) => `live-sound-${liveId}`;
const toPlay = ({ sound, url }: Heard): Playable | null => (!sound ? null : SOUNDS.some((s) => s.id === sound) ? (sound as SoundId) : url && /^https:\/\//.test(url) ? { id: sound, url } : null);

/** Plays soundboard sounds sent by somebody whose iPhone app has the microphone. */
export class HeardSounds {
  private ctx: AudioContext | null = null;
  private playing = new Map<string, AudioBufferSourceNode>();
  private turn = new Map<string, number>();
  constructor(private me: string) {
    // Browsers only let a page make sound after a tap, so be ready from the first one. The iPhone app doesn't need that,
    // and a page that opens its sound early there can cut off the live's.
    if (!inPhoneApp()) window.addEventListener("pointerdown", this.wake);
  }
  private wake = () => { void this.open()?.resume().catch(() => undefined); };
  private open() { return (this.ctx ??= typeof AudioContext === "undefined" ? null : new AudioContext()); }

  async hear(heard: Heard) {
    const by = heard.by;
    if (!by) return;
    const turn = (this.turn.get(by) ?? 0) + 1;
    this.turn.set(by, turn);
    const wanted = toPlay(heard), ctx = wanted && document.visibilityState === "visible" ? this.open() : null;
    if (!wanted || !ctx) { this.stop(by); return; }
    // A phone that isn't ready to make sound may never answer. A late sound is worse than none.
    const [buffer] = await Promise.all([getSound(wanted), Promise.race([ctx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 800))])]);
    if (this.ctx !== ctx || this.turn.get(by) !== turn || ctx.state !== "running") return;
    this.stop(by);
    const { speakerVolume, people } = livePrefs(), node = ctx.createBufferSource(), level = ctx.createGain();
    node.buffer = buffer;
    level.gain.value = Math.min(1, Math.max(0, heard.loud ?? 0.6)) * (by === this.me ? 1 : (speakerVolume * (people[by] ?? 100)) / 10_000);
    node.connect(level); level.connect(ctx.destination);
    node.onended = () => { level.disconnect(); if (this.playing.get(by) === node) this.playing.delete(by); };
    this.playing.set(by, node);
    node.start();
  }
  private stop(by: string) { const node = this.playing.get(by); this.playing.delete(by); node?.stop(); }
  close() {
    window.removeEventListener("pointerdown", this.wake);
    for (const by of [...this.playing.keys()]) this.stop(by);
    void this.ctx?.close().catch(() => undefined); this.ctx = null; this.turn.clear();
  }
}
