import { buzz } from "@/lib/native";

/** The sound of a phone ringing, made in the browser. "in" is somebody calling you, "out" is waiting for them to pick up. */
const TUNES = {
  in: { every: 2600, notes: [[660, 0], [880, 0.16], [1100, 0.32], [880, 0.62], [1100, 0.78]], length: 0.22, loud: 0.22 },
  out: { every: 3600, notes: [[425, 0]], length: 1, loud: 0.06 },
} as const;

/** Starts ringing. Call what it returns to stop. */
export function ring(kind: keyof typeof TUNES): () => void {
  const tune = TUNES[kind];
  let ctx: AudioContext | null = null;
  try { ctx = new AudioContext(); } catch { /* No sound here. The screen still shows the call. */ }
  // Phones keep sound off until you touch the page.
  const wake = () => { if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined); };
  const once = () => {
    if (kind === "in") { buzz(); try { navigator.vibrate?.([300, 200, 300]); } catch { /* Not every phone buzzes. */ } }
    if (ctx?.state !== "running") return;
    for (const [hz, after] of tune.notes) {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + 0.02 + after;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(tune.loud, at + 0.02); g.gain.setValueAtTime(tune.loud, at + tune.length * 0.6); g.gain.linearRampToValueAtTime(0, at + tune.length);
      o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + tune.length + 0.02);
    }
  };
  wake();
  const first = setTimeout(once, 120), timer = setInterval(once, tune.every);
  document.addEventListener("pointerdown", wake);
  return () => {
    clearTimeout(first); clearInterval(timer); document.removeEventListener("pointerdown", wake);
    if (kind === "in") { try { navigator.vibrate?.(0); } catch { /* Same. */ } }
    void ctx?.close().catch(() => undefined);
  };
}
