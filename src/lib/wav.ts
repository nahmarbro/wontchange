/** Soundboard clips are always the same plain kind of file: one channel, 16 bits, 24 kHz, five seconds at most. */
export const WAV_RATE = 24_000, MAX_SECONDS = 5;

export function toWav(samples: Float32Array, rate = WAV_RATE): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2), v = new DataView(out.buffer);
  const word = (at: number, text: string) => [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); word(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  word(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return out;
}
/** Only the exact kind toWav makes gets through, so nothing else can be hidden in the file. */
export function isOurWav(b: Uint8Array): boolean {
  if (b.length < 44 + WAV_RATE / 10 || b.length > 44 + WAV_RATE * 2 * MAX_SECONDS + 2 || b.length % 2) return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), word = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  return word(0) === "RIFF" && v.getUint32(4, true) === b.length - 8 && word(8) === "WAVE" && word(12) === "fmt " && v.getUint32(16, true) === 16 && v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1
    && v.getUint32(24, true) === WAV_RATE && v.getUint32(28, true) === WAV_RATE * 2 && v.getUint16(32, true) === 2 && v.getUint16(34, true) === 16 && word(36) === "data" && v.getUint32(40, true) === b.length - 44;
}
export function toBase64(b: Uint8Array): string {
  let text = "";
  for (let i = 0; i < b.length; i += 8192) text += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(text);
}
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
