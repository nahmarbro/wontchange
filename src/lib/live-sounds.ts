/** The soundboard. Every sound is made from scratch in the browser, so there are no files to load and nobody's recording to borrow. */
export const SOUNDS = [
  { id: "horn", name: "Air horn", color: "#ff4f9a" },
  { id: "rimshot", name: "Ba dum tss", color: "#c6ff1a" },
  { id: "womp", name: "Womp womp", color: "#22d3ff" },
  { id: "clap", name: "Applause", color: "#ffd23f" },
  { id: "crickets", name: "Crickets", color: "#6fe0b4" },
  { id: "ding", name: "Correct", color: "#a98bff" },
  { id: "buzzer", name: "Wrong", color: "#ff7a59" },
  { id: "boom", name: "Boom", color: "#ffffff" },
] as const;
export type SoundId = (typeof SOUNDS)[number]["id"];

type Ctx = OfflineAudioContext;
function tone(c: Ctx, type: OscillatorType, from: number, to: number, at: number, length: number, loud: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + length);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.012); g.gain.setValueAtTime(loud, at + length * 0.7); g.gain.linearRampToValueAtTime(0, at + length);
  o.connect(g).connect(c.destination); o.start(at); o.stop(at + length);
}
function noise(c: Ctx, at: number, length: number, loud: number, kind: BiquadFilterType, hz: number) {
  const buffer = c.createBuffer(1, Math.ceil(length * c.sampleRate), c.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buffer; f.type = kind; f.frequency.value = hz;
  g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + length);
  s.connect(f).connect(g).connect(c.destination); s.start(at);
}
const MAKE: Record<SoundId, [number, (c: Ctx) => void]> = {
  horn: [1.5, (c) => { for (const [at, length] of [[0, 0.16], [0.22, 0.16], [0.44, 0.95]] as const) for (const hz of [466, 470, 587]) tone(c, "sawtooth", hz, hz * 0.985, at, length, 0.22); }],
  rimshot: [1.7, (c) => { for (const at of [0, 0.18]) { tone(c, "sine", 210, 120, at, 0.16, 0.7); noise(c, at, 0.12, 0.5, "bandpass", 1800); } tone(c, "sine", 120, 55, 0.42, 0.25, 0.8); noise(c, 0.42, 1.2, 0.45, "highpass", 6000); }],
  womp: [2.4, (c) => { [311, 294, 277].forEach((hz, i) => tone(c, "sawtooth", hz, hz * 0.97, i * 0.42, 0.36, 0.3)); tone(c, "sawtooth", 262, 215, 1.26, 1.05, 0.34); }],
  clap: [2.8, (c) => { for (let i = 0; i < 260; i++) { const at = Math.random() ** 1.3 * 2.6; noise(c, at, 0.05, 0.5 * (1 - at / 3), "bandpass", 900 + Math.random() * 1600); } }],
  crickets: [2.6, (c) => { for (const start of [0, 0.85, 1.7]) for (let i = 0; i < 6; i++) tone(c, "sine", 4300, 4350, start + i * 0.065, 0.04, 0.35); }],
  ding: [1.1, (c) => { tone(c, "sine", 988, 988, 0, 0.16, 0.5); tone(c, "sine", 1319, 1319, 0.14, 0.8, 0.5); }],
  buzzer: [0.9, (c) => { for (const hz of [110, 116]) tone(c, "square", hz, hz, 0, 0.8, 0.3); }],
  boom: [2, (c) => { tone(c, "sine", 130, 32, 0, 1.8, 0.95); noise(c, 0, 0.5, 0.6, "lowpass", 400); }],
};
/** One of the built-in sounds, or a member's own clip. */
export type Playable = SoundId | { id: string; url: string };
async function render(sound: Playable): Promise<AudioBuffer> {
  if (typeof sound !== "string") {
    const file = await fetch(sound.url);
    if (!file.ok) throw new Error("gone");
    return new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
  }
  const [seconds, draw] = MAKE[sound], c = new OfflineAudioContext(1, Math.ceil(seconds * 44100), 44100);
  draw(c);
  return c.startRendering();
}
const made = new Map<string, Promise<AudioBuffer>>();
export function getSound(wanted: Playable): Promise<AudioBuffer> {
  const id = typeof wanted === "string" ? wanted : wanted.id, have = made.get(id);
  if (have) return have;
  const sound = render(wanted).then((buffer) => {
    // The same peak for every sound, so none of them jumps out at people.
    const data = buffer.getChannelData(0);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    if (peak) for (let i = 0; i < data.length; i++) data[i]! *= 0.8 / peak;
    return buffer;
  });
  made.set(id, sound);
  sound.catch(() => made.delete(id));
  return sound;
}
