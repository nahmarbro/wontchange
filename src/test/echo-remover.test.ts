import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

type Canceller = { run(left: Float32Array, right: Float32Array, heard: Float32Array[]): void };
new Function(readFileSync("public/echo-remover.js", "utf8"))();
const Canceller = (globalThis as unknown as { WcEchoCanceller: new (voices: number) => Canceller }).WcEchoCanceller;

/** How much quieter the voice is at the end, and how much the movie changed, in dB. */
function listen(echo: number) {
  const N = 512, RATE = 48_000, blocks = 900, late = 5200, n = N * blocks;
  let seed = 3;
  const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
  const voice = new Float32Array(n), movie = new Float32Array(n);
  let soft = 0, low = 0;
  for (let i = 0; i < n; i++) { soft += (noise() - soft) * 0.4; voice[i] = soft * 0.4 * Math.max(0, Math.sin((2 * Math.PI * 2.5 * i) / RATE)); low += (noise() - low) * 0.1; movie[i] = low * 0.3 + 0.03 * Math.sin((2 * Math.PI * 330 * i) / RATE); }
  const clean = new Canceller(2), nobody = new Float32Array(N);
  let was = 0, left = 0, film = 0;
  for (let b = 0; b < blocks; b++) {
    const at = b * N, l = new Float32Array(N), r = new Float32Array(N), sent = (i: number) => (at + i >= late ? voice[at + i - late]! * echo : 0);
    for (let i = 0; i < N; i++) l[i] = r[i] = movie[at + i]! + sent(i);
    clean.run(l, r, [voice.subarray(at, at + N), nobody]);
    if (b < blocks * 0.75) continue;
    for (let i = 0; i < N; i++) { was += sent(i) ** 2; left += (l[i]! - movie[at + i]!) ** 2; film += movie[at + i]! ** 2; }
  }
  return { gone: 10 * Math.log10(was / left), harm: 10 * Math.log10(film / left) };
}

it("takes a voice out of a movie's sound", () => { expect(listen(0.8).gone).toBeGreaterThan(15); }, 30_000);
it("leaves the movie alone when no voice is in it", () => { expect(listen(0).harm).toBeGreaterThan(20); }, 30_000);
