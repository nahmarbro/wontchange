import { encode } from "fast-png";
import { decompressFrames, parseGIF } from "gifuct-js";
import { NOTE_PHOTO_MAX_BYTES } from "./notes-photo";

const MAX_FRAMES = 16;
const MAX_SIDE = 512;
const MAX_TOTAL_PIXELS = 2_500_000;
const invalid = "Choose a GIF with up to 16 frames, at most 512 pixels per side and under 2 MB.";

export function gifReviewFrames(bytes: Uint8Array): Uint8Array[] {
  if (bytes.length > NOTE_PHOTO_MAX_BYTES || bytes.length < 14 || bytes.at(-1) !== 0x3b) throw new Error(invalid);
  const source = new Uint8Array(bytes).buffer;
  const gif = parseGIF(source);
  const { width, height } = gif.lsd;
  const images = gif.frames.filter((frame) => "image" in frame);
  if (gif.header.signature !== "GIF" || !["87a", "89a"].includes(gif.header.version) ||
      !width || !height || width > MAX_SIDE || height > MAX_SIDE ||
      !images.length || images.length > MAX_FRAMES || width * height * images.length > MAX_TOTAL_PIXELS) {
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
    const rendered = encode({ data: pixels, width, height, channels: 4 });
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
