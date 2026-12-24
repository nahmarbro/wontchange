import { encode } from "fast-png";
import { decompressFrames, parseGIF } from "gifuct-js";
import { NOTE_PHOTO_MAX_BYTES } from "./notes-photo";

const MAX_FRAMES = 16;
const MAX_SIDE = 512;
const MAX_TOTAL_PIXELS = 2_500_000;
const invalid = "Choose a GIF with up to 16 frames, at most 512 pixels per side and under 2 MB.";

/** Every frame as people see it, one after another. Throws when the GIF is more than can be checked. */
function walkFrames<T>(bytes: Uint8Array, maxFrames: number, look: (pixels: Uint8Array, width: number, height: number) => T): T[] {
  if (bytes.length > NOTE_PHOTO_MAX_BYTES || bytes.length < 14 || bytes.at(-1) !== 0x3b) throw new Error(invalid);
  const source = new Uint8Array(bytes).buffer;
  const gif = parseGIF(source);
  const { width, height } = gif.lsd;
  const images = gif.frames.filter((frame) => "image" in frame);
  if (gif.header.signature !== "GIF" || !["87a", "89a"].includes(gif.header.version) ||
      !width || !height || width > MAX_SIDE || height > MAX_SIDE ||
      !images.length || images.length > maxFrames || width * height * images.length > MAX_TOTAL_PIXELS) {
    throw new Error(invalid);
  }
  for (const { image: { descriptor } } of images) {
    if (!descriptor.width || !descriptor.height || descriptor.left + descriptor.width > width ||
        descriptor.top + descriptor.height > height) throw new Error(invalid);
  }

  const pixels = new Uint8Array(width * height * 4);
  return decompressFrames(gif, true).map(({ dims, patch, disposalType }) => {
    if (disposalType > 3) throw new Error(invalid);
    const previous = disposalType === 3 ? pixels.slice() : null;
    for (let y = 0; y < dims.height; y++) {
      for (let x = 0; x < dims.width; x++) {
        const from = (y * dims.width + x) * 4;
        if (!patch[from + 3]) continue;
        const to = ((dims.top + y) * width + dims.left + x) * 4;
        pixels.set(patch.subarray(from, from + 4), to);
      }
    }
    const rendered = look(pixels, width, height);
    if (previous) pixels.set(previous);
    if (disposalType === 2) {
      for (let y = 0; y < dims.height; y++) {
        const from = ((dims.top + y) * width + dims.left) * 4;
        pixels.fill(0, from, from + dims.width * 4);
      }
    }
    return rendered;
  });
}

export function gifReviewFrames(bytes: Uint8Array): Uint8Array[] {
  return walkFrames(bytes, MAX_FRAMES, (data, width, height) => encode({ data, width, height, channels: 4 }));
}

const SHEET_FRAMES = 36;

/**
 * Profile pictures and backgrounds can have more frames, so they are laid out side by side at full size,
 * a few to a sheet. Every frame is still on a sheet; only a frame that is exactly like the last one is left out.
 */
export function gifReviewSheets(bytes: Uint8Array): Uint8Array[] {
  let width = 0, height = 0;
  const frames: Uint8Array[] = [];
  walkFrames(bytes, SHEET_FRAMES, (pixels, w, h) => {
    width = w; height = h;
    const last = frames[frames.length - 1];
    if (!last || last.some((value, i) => value !== pixels[i])) frames.push(pixels.slice());
  });
  const across = Math.max(1, Math.min(3, Math.floor(1024 / Math.max(width, height))));
  const sheets: Uint8Array[] = [];
  for (let start = 0; start < frames.length; start += across * across) {
    const some = frames.slice(start, start + across * across);
    const columns = Math.min(across, some.length), rows = Math.ceil(some.length / across), wide = columns * width;
    // Gray behind see-through parts, so neither black nor white drawings can hide on it.
    const data = new Uint8Array(wide * rows * height * 3).fill(128);
    some.forEach((frame, n) => {
      const left = (n % across) * width, top = Math.floor(n / across) * height;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const from = (y * width + x) * 4;
        if (!frame[from + 3]) continue;
        const to = ((top + y) * wide + left + x) * 3;
        data[to] = frame[from]!; data[to + 1] = frame[from + 1]!; data[to + 2] = frame[from + 2]!;
      }
    });
    sheets.push(encode({ data, width: wide, height: rows * height, channels: 3 }));
  }
  return sheets;
}
