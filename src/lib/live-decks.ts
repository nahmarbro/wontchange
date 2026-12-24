import { onComputer } from "./live-prefs";
import { crossfade } from "./radio";

/** Where the decks plug in: mixed with your voice on its way to the live. */
export type MusicLine = { ctx: AudioContext; input: AudioNode; release(): void };
export const PADS = [["echo", "Echo"], ["slowed", "Slowed"], ["fast", "Sped up"], ["filter", "Filter"], ["bass", "Bass"]] as const;
export type Pad = (typeof PADS)[number][0];
type Side = "a" | "b";
type Deck = { audio: HTMLAudioElement; level: GainNode };

/** Two songs from the app's music library, a crossfader and effects. Everyone hears it live, along with your voice. */
export class Decks {
  private decks: Record<Side, Deck>;
  private filter: BiquadFilterNode; private bass: BiquadFilterNode; private wet: GainNode;
  private pads = new Set<Pad>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(private line: MusicLine, private changed: () => void) {
    const { ctx, input } = line;
    this.filter = ctx.createBiquadFilter(); this.filter.type = "lowpass"; this.filter.frequency.value = 20_000;
    this.bass = ctx.createBiquadFilter(); this.bass.type = "lowshelf"; this.bass.frequency.value = 140;
    const delay = ctx.createDelay(1), again = ctx.createGain(), master = ctx.createDynamicsCompressor();
    this.wet = ctx.createGain(); this.wet.gain.value = 0;
    delay.delayTime.value = 0.34; again.gain.value = 0.42;
    this.filter.connect(this.bass); this.bass.connect(master);
    this.bass.connect(this.wet); this.wet.connect(delay); delay.connect(again); again.connect(delay); delay.connect(master);
    // To everybody else, and to you.
    master.connect(input); master.connect(ctx.destination);
    this.decks = { a: this.deck(), b: this.deck() };
    this.fade(0);
    document.addEventListener("visibilitychange", this.away);
  }
  private deck(): Deck {
    const audio = new Audio(), level = this.line.ctx.createGain();
    audio.crossOrigin = "anonymous"; audio.preservesPitch = false;
    this.line.ctx.createMediaElementSource(audio).connect(level); level.connect(this.filter);
    audio.onplay = audio.onpause = audio.onended = this.changed;
    return { audio, level };
  }
  /** Phones put mixers to sleep in the background, so stop instead of stuttering. */
  private away = () => { if (document.visibilityState !== "visible" && !onComputer()) { this.decks.a.audio.pause(); this.decks.b.audio.pause(); } };
  private to(param: AudioParam, value: number, seconds = 0.08) { param.cancelScheduledValues(this.line.ctx.currentTime); param.setTargetAtTime(value, this.line.ctx.currentTime, seconds); }
  private later(go: () => void, ms: number) { const t = setTimeout(() => { this.timers.delete(t); go(); }, ms); this.timers.add(t); }
  private speed() { return this.pads.has("slowed") ? 0.84 : this.pads.has("fast") ? 1.2 : 1; }

  load(side: Side, url: string) { const { audio } = this.decks[side]; audio.src = url; audio.playbackRate = this.speed(); this.changed(); }
  playing(side: Side) { const { audio } = this.decks[side]; return !audio.paused && !audio.ended; }
  async toggle(side: Side) {
    const { audio } = this.decks[side];
    if (this.playing(side)) { audio.pause(); return; }
    await this.line.ctx.resume();
    audio.playbackRate = this.speed();
    await audio.play();
  }
  /** 0 is all deck A, 1 is all deck B. */
  fade(slide: number) { const [a, b] = crossfade(slide); this.to(this.decks.a.level.gain, a, 0.02); this.to(this.decks.b.level.gain, b, 0.02); }
  set(pads: ReadonlySet<Pad>) {
    this.pads = new Set(pads);
    this.to(this.wet.gain, pads.has("echo") ? 0.55 : 0);
    this.to(this.filter.frequency, pads.has("filter") ? 520 : 20_000);
    this.to(this.bass.gain, pads.has("bass") ? 9 : 0);
    for (const { audio } of [this.decks.a, this.decks.b]) audio.playbackRate = this.speed();
  }
  /** The record slows to a stop, then starts over. */
  spinBack() {
    for (const { audio } of [this.decks.a, this.decks.b].filter((d) => !d.audio.paused)) {
      [0.7, 0.45, 0.25].forEach((rate, i) => this.later(() => { audio.playbackRate = rate; }, i * 160));
      this.later(() => { audio.currentTime = 0; audio.playbackRate = this.speed(); }, 560);
    }
  }
  /** Muffles everything for two seconds, then lets it all back in at once. */
  drop() {
    this.to(this.filter.frequency, 260, 0.4); this.to(this.wet.gain, 0.6);
    this.later(() => { this.to(this.filter.frequency, this.pads.has("filter") ? 520 : 20_000, 0.01); this.to(this.wet.gain, this.pads.has("echo") ? 0.55 : 0, 0.01); }, 2000);
  }
  close() {
    document.removeEventListener("visibilitychange", this.away);
    this.timers.forEach(clearTimeout);
    for (const { audio, level } of [this.decks.a, this.decks.b]) { audio.onplay = audio.onpause = audio.onended = null; audio.pause(); audio.removeAttribute("src"); level.disconnect(); }
    this.filter.disconnect(); this.bass.disconnect(); this.wet.disconnect();
    this.line.release();
  }
}
