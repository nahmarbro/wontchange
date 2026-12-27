/** iPhones ignore the volume of a sound on a page and always play it full. Everywhere else it just works. */
let works: boolean | undefined;
export function volumeWorks() {
  if (works === undefined) {
    if (typeof Audio === "undefined") return true;
    const test = new Audio();
    test.volume = 0.5;
    works = test.volume === 0.5;
  }
  return works;
}

let ctx: AudioContext | null = null;
const users = new Set<() => void>();
const tell = () => users.forEach((u) => u());
const wake = () => { if (ctx && ctx.state !== "running") void ctx.resume().catch(() => undefined); };

/**
 * Makes a sound quieter where the page can't set its volume. `use` gets the quieter sound, or null whenever the phone has put the mixer
 * to sleep, so people are still heard. Nothing is ever plugged into the mixer's own speakers, because phones only keep it awake in the background without that.
 */
export function turnDown(stream: MediaStream, loud: number, use: (quieter: MediaStream | null) => void) {
  if (typeof AudioContext === "undefined") { use(null); return { set: (_: number) => {}, close: () => {} }; }
  if (!ctx) {
    ctx = new AudioContext();
    ctx.addEventListener("statechange", tell);
    // A phone may only let it start with a touch.
    window.addEventListener("pointerdown", wake);
    document.addEventListener("visibilitychange", wake);
  }
  const mine = ctx, source = mine.createMediaStreamSource(stream), gain = mine.createGain(), out = mine.createMediaStreamDestination();
  gain.gain.value = loud;
  source.connect(gain); gain.connect(out);
  let was: boolean | undefined;
  const look = () => { const on = mine.state === "running"; if (on !== was) { was = on; use(on ? out.stream : null); } };
  users.add(look);
  look(); wake();
  return {
    set: (v: number) => { gain.gain.value = v; },
    close() {
      users.delete(look); source.disconnect(); gain.disconnect();
      if (users.size || ctx !== mine) return;
      window.removeEventListener("pointerdown", wake); document.removeEventListener("visibilitychange", wake); mine.removeEventListener("statechange", tell);
      ctx = null; void mine.close().catch(() => undefined);
    },
  };
}
