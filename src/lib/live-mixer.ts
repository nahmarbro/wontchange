import { livePrefs, onComputer } from "./live-prefs";
import { getSound, type Playable } from "./live-sounds";

/**
 * Mixes the soundboard into your voice, and turns your microphone up or down.
 * Your plain microphone is sent whenever there's nothing to mix, because phones put mixers to sleep in the background.
 */
export class VoiceMixer {
  private ctx: AudioContext | null = null;
  private out: MediaStreamAudioDestinationNode | null = null;
  private gain: GainNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private mic: MediaStreamTrack | null = null;
  private playing: AudioBufferSourceNode | null = null;
  constructor(private changed: () => void) { document.addEventListener("visibilitychange", this.away); }
  /** Leaving the app on a phone puts the mixer to sleep, so drop the sound and go straight back to the plain microphone. */
  private away = () => {
    if (document.visibilityState === "visible" || onComputer() || !this.playing) return;
    const sound = this.playing;
    this.playing = null; sound.stop(); this.changed();
  };

  private open() {
    if (this.ctx) return this.ctx;
    this.ctx = new AudioContext();
    this.out = this.ctx.createMediaStreamDestination();
    this.gain = this.ctx.createGain();
    this.gain.connect(this.out);
    return this.ctx;
  }
  /** The track to send right now for this microphone. */
  track(mic: MediaStreamTrack): MediaStreamTrack {
    const loud = onComputer() ? livePrefs().micVolume / 100 : 1;
    if (typeof AudioContext === "undefined" || (loud === 1 && !this.playing)) return mic;
    const ctx = this.open();
    void ctx.resume().catch(() => undefined);
    if (this.mic !== mic) { this.source?.disconnect(); this.source = ctx.createMediaStreamSource(new MediaStream([mic])); this.source.connect(this.gain!); this.mic = mic; }
    this.gain!.gain.value = loud;
    return this.out!.stream.getAudioTracks()[0]!;
  }
  async play(id: Playable) {
    const ctx = this.open();
    void ctx.resume().catch(() => undefined);
    const buffer = await getSound(id);
    if (this.ctx !== ctx || (document.visibilityState !== "visible" && !onComputer())) return;
    this.playing?.stop();
    const sound = ctx.createBufferSource(), level = ctx.createGain();
    sound.buffer = buffer; level.gain.value = livePrefs().soundVolume / 100;
    sound.connect(level);
    // To everybody else, and to you.
    level.connect(this.out!); level.connect(ctx.destination);
    sound.onended = () => { level.disconnect(); if (this.playing === sound) { this.playing = null; this.changed(); } };
    this.playing = sound;
    this.changed();
    sound.start(ctx.currentTime + 0.05);
  }
  stop() { this.playing?.stop(); }
  close() { document.removeEventListener("visibilitychange", this.away); this.playing = null; void this.ctx?.close().catch(() => undefined); this.ctx = null; this.mic = null; }
}
