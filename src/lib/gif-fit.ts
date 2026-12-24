import type { ParsedFrame, ParsedGif } from "gifuct-js";
import { chooseFrames, shrinkPixels, writeGif, type Frame } from "./gif-write";

// These sit under what gifReviewSheets in notes-gif.server.ts will read. Every frame gets looked at, so small means quick and free.
const MOST_BYTES = 2 * 1024 * 1024;
const FITS = { avatar: { side: 192, frames: 36, pixels: 1_400_000 }, background: { side: 512, frames: 16, pixels: 2_400_000 } } as const;
const BAD = "That GIF can't be opened. Try saving it again, or pick another one.";

/** Draws each frame on top of the last one, the way a GIF plays. */
export function layer(canvas: Uint8Array, width: number, frame: Pick<ParsedFrame, "dims" | "patch" | "disposalType">, show: () => void) {
  const { dims, patch, disposalType } = frame, height = canvas.length / 4 / width;
  const before = disposalType === 3 ? canvas.slice() : null;
  for (let y = 0; y < dims.height; y++) for (let x = 0; x < dims.width; x++) {
    const from = (y * dims.width + x) * 4, tx = dims.left + x, ty = dims.top + y;
    if (!patch[from + 3] || tx >= width || ty >= height) continue;
    const to = (ty * width + tx) * 4;
    canvas[to] = patch[from]!; canvas[to + 1] = patch[from + 1]!; canvas[to + 2] = patch[from + 2]!; canvas[to + 3] = patch[from + 3]!;
  }
  show();
  if (before) canvas.set(before);
  if (disposalType === 2) for (let y = dims.top; y < Math.min(height, dims.top + dims.height); y++) canvas.fill(0, (y * width + dims.left) * 4, (y * width + Math.min(width, dims.left + dims.width)) * 4);
}

export async function fitBytes(bytes: Uint8Array, kind: keyof typeof FITS): Promise<Uint8Array> {
  const { parseGIF, decompressFrame } = await import("gifuct-js");
  const fit = FITS[kind];
  let gif: ParsedGif;
  try { gif = parseGIF(new Uint8Array(bytes).buffer); } catch { throw new Error(BAD); }
  const { width, height } = gif.lsd;
  // A list of frames with their own pixels. The rest are notes and timing.
  const raw = (gif.frames as unknown as { image?: unknown; gce?: { delay?: number } }[]).filter((f) => f.image);
  if (!width || !height || width * height > 6_000_000 || !raw.length) throw new Error(BAD);
  // Browsers play anything faster than 20 ms at 100 ms, so this does too.
  const delays = raw.map((f) => { const ms = (f.gce?.delay ?? 10) * 10; return ms < 20 ? 100 : ms; });
  const keep = chooseFrames(delays, fit.frames), wanted = new Map(keep.map((k) => [k.index, k.delay]));
  let scale = Math.min(1, fit.side / Math.max(width, height), Math.sqrt(fit.pixels / (width * height * keep.length)));
  const canvas = new Uint8Array(width * height * 4), last = keep[keep.length - 1]!.index;
  let w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
  let frames: Frame[] = [];
  for (let i = 0; i <= last; i++) {
    let frame: ParsedFrame | undefined;
    try { frame = decompressFrame(raw[i] as never, gif.gct as never, true) as ParsedFrame; } catch { throw new Error(BAD); }
    if (!frame?.patch) continue;
    layer(canvas, width, frame, () => { const delay = wanted.get(i); if (delay !== undefined) frames.push({ pixels: shrinkPixels(canvas, width, height, w, h), delay }); });
    // Let the phone breathe, so the page doesn't freeze on a long one.
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
  }
  if (!frames.length) throw new Error(BAD);
  for (;;) {
    const made = writeGif(frames, w, h);
    if (made.length < MOST_BYTES * 0.95 || w < 40 || h < 40) return made;
    scale = 0.85;
    const nw = Math.max(1, Math.floor(w * scale)), nh = Math.max(1, Math.floor(h * scale));
    frames = frames.map((f) => ({ delay: f.delay, pixels: shrinkPixels(f.pixels, w, h, nw, nh) }));
    w = nw; h = nh;
  }
}

/** Makes any GIF small enough for the safety check, and keeps it moving. Other pictures are left alone. */
export async function fitGif(file: File, kind: keyof typeof FITS): Promise<File> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(8, 16) === "WEBPVP8X" && bytes[20]! & 2) throw new Error("That one moves but it isn't a real GIF (it's a WebP). Save it as a GIF and try again.");
  if (text(0, 4) !== "GIF8") return file;
  if (file.size > 30 * 1024 * 1024) throw new Error("That GIF is over 30 MB. Pick a smaller one.");
  const made = await fitBytes(bytes, kind);
  return new File([made as BlobPart], "picture.gif", { type: "image/gif" });
}
