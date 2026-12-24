// Writes a small animated GIF. Kept in the app so nobody's picture goes to an outside service just to be made smaller.
export type Frame = { /** RGBA, row by row. */ pixels: Uint8ClampedArray | Uint8Array; /** Milliseconds. */ delay: number };
const SEE_THROUGH = 0;

/** Up to 255 colors that suit all the frames together, and which one each color becomes. Color 0 is see-through. */
export function pickColors(frames: Frame[]) {
  const count = new Uint32Array(32768), sums = [new Float64Array(32768), new Float64Array(32768), new Float64Array(32768)] as const;
  for (const { pixels } of frames) for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!, bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    count[bin]!++; sums[0][bin]! += r; sums[1][bin]! += g; sums[2][bin]! += b;
  }
  const used: number[] = [];
  for (let bin = 0; bin < 32768; bin++) if (count[bin]) used.push(bin);
  const part = (bin: number, c: number) => (bin >> (10 - c * 5)) & 31;
  type Box = { bins: number[]; channel: number; weight: number };
  const measure = (bins: number[]): Box => {
    let channel = 0, widest = -1, total = 0;
    for (const bin of bins) total += count[bin]!;
    for (let c = 0; c < 3; c++) {
      let low = 31, high = 0;
      for (const bin of bins) { const v = part(bin, c); if (v < low) low = v; if (v > high) high = v; }
      if (high - low > widest) { widest = high - low; channel = c; }
    }
    return { bins, channel, weight: widest * Math.sqrt(total) };
  };
  // Median cut: keep splitting whichever group of colors is the most spread out.
  const boxes = used.length ? [measure(used)] : [];
  while (boxes.length < 255) {
    let at = -1;
    boxes.forEach((box, i) => { if (box.bins.length > 1 && (at < 0 || box.weight > boxes[at]!.weight)) at = i; });
    if (at < 0) break;
    const { bins, channel } = boxes[at]!;
    bins.sort((a, b) => part(a, channel) - part(b, channel));
    const half = bins.reduce((n, bin) => n + count[bin]!, 0) / 2;
    let cut = 1, seen = count[bins[0]!]!;
    while (cut < bins.length - 1 && seen < half) seen += count[bins[cut++]!]!;
    boxes.splice(at, 1, measure(bins.slice(0, cut)), measure(bins.slice(cut)));
  }
  const palette = new Uint8Array(256 * 3), lookup = new Uint8Array(32768);
  boxes.forEach(({ bins }, i) => {
    let n = 0; const total = [0, 0, 0];
    for (const bin of bins) { n += count[bin]!; for (let c = 0; c < 3; c++) total[c]! += sums[c]![bin]!; lookup[bin] = i + 1; }
    for (let c = 0; c < 3; c++) palette[(i + 1) * 3 + c] = Math.round(total[c]! / n);
  });
  return { palette, lookup };
}

/** LZW with 8 bit colors, the way GIF wants it. */
function squeeze(indexes: Uint8Array, out: number[]) {
  const CLEAR = 256, END = 257;
  let size = 9, next = 258, hold = 0, held = 0, block: number[] = [];
  let table = new Map<number, number>();
  const flush = () => { if (block.length) { out.push(block.length); for (const b of block) out.push(b); block = []; } };
  const put = (code: number) => { hold |= code << held; held += size; while (held >= 8) { block.push(hold & 255); hold >>>= 8; held -= 8; if (block.length === 255) flush(); } };
  out.push(8);
  put(CLEAR);
  let run = indexes[0]!;
  for (let i = 1; i < indexes.length; i++) {
    const pixel = indexes[i]!, key = (run << 8) | pixel, known = table.get(key);
    if (known !== undefined) { run = known; continue; }
    put(run);
    if (next < 4096) { if (next === 1 << size && size < 12) size++; table.set(key, next++); }
    else { put(CLEAR); table = new Map(); size = 9; next = 258; }
    run = pixel;
  }
  put(run);
  // The reader learns one more code from that last one, which can make the end code a bit wider.
  if (next < 4096 && next === 1 << size && size < 12) size++;
  put(END);
  if (held) block.push(hold & 255);
  flush();
  out.push(0);
}

export function writeGif(frames: Frame[], width: number, height: number): Uint8Array {
  const { palette, lookup } = pickColors(frames), out: number[] = [];
  const text = (s: string) => { for (const c of s) out.push(c.charCodeAt(0)); }, two = (n: number) => { out.push(n & 255, (n >> 8) & 255); };
  text("GIF89a"); two(width); two(height); out.push(0xf7, SEE_THROUGH, 0);
  for (const v of palette) out.push(v);
  if (frames.length > 1) { out.push(0x21, 0xff, 11); text("NETSCAPE2.0"); out.push(3, 1, 0, 0, 0); }
  const indexes = new Uint8Array(width * height);
  for (const { pixels, delay } of frames) {
    for (let i = 0, p = 0; i < indexes.length; i++, p += 4) indexes[i] = pixels[p + 3]! < 128 ? SEE_THROUGH : lookup[((pixels[p]! >> 3) << 10) | ((pixels[p + 1]! >> 3) << 5) | (pixels[p + 2]! >> 3)]!;
    // Every frame is whole, and the one before it is wiped first, so see-through parts stay see-through.
    out.push(0x21, 0xf9, 4, (2 << 2) | 1); two(Math.max(2, Math.round(delay / 10))); out.push(SEE_THROUGH, 0);
    out.push(0x2c); two(0); two(0); two(width); two(height); out.push(0);
    squeeze(indexes, out);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}

/** Which frames to keep, spread evenly over the time it plays, and how long each one stays. It takes as long as it did before. */
export function chooseFrames(delays: number[], most: number): { index: number; delay: number }[] {
  if (delays.length <= most) return delays.map((delay, index) => ({ index, delay }));
  const total = delays.reduce((a, b) => a + b, 0), step = total / most, starts: number[] = [];
  let at = 0;
  for (const d of delays) { starts.push(at); at += d; }
  const picked: number[] = [];
  for (let i = 0, f = 0; i < most; i++) { while (f + 1 < starts.length && starts[f + 1]! <= i * step + 0.001) f++; if (picked[picked.length - 1] !== f) picked.push(f); }
  return picked.map((index, i) => ({ index, delay: (i + 1 < picked.length ? starts[picked[i + 1]!]! : total) - starts[index]! }));
}

/** Smaller, by averaging. See-through edges stay clean because color only counts where it can be seen. */
export function shrinkPixels(from: Uint8ClampedArray | Uint8Array, w: number, h: number, toW: number, toH: number): Uint8ClampedArray {
  const to = new Uint8ClampedArray(toW * toH * 4);
  for (let y = 0; y < toH; y++) {
    const top = Math.floor((y * h) / toH), bottom = Math.max(top + 1, Math.floor(((y + 1) * h) / toH));
    for (let x = 0; x < toW; x++) {
      const left = Math.floor((x * w) / toW), right = Math.max(left + 1, Math.floor(((x + 1) * w) / toW));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = top; sy < bottom; sy++) for (let sx = left; sx < right; sx++) { const p = (sy * w + sx) * 4, alpha = from[p + 3]!; r += from[p]! * alpha; g += from[p + 1]! * alpha; b += from[p + 2]! * alpha; a += alpha; n++; }
      const p = (y * toW + x) * 4;
      if (a) { to[p] = r / a; to[p + 1] = g / a; to[p + 2] = b / a; to[p + 3] = a / n; }
    }
  }
  return to;
}
