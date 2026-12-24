import { decode } from "fast-png";
import { decompressFrames, parseGIF } from "gifuct-js";
import { describe, expect, it } from "vitest";
import { fitBytes, fitGif } from "@/lib/gif-fit";
import { chooseFrames, writeGif } from "@/lib/gif-write";
import { gifReviewFrames, gifReviewSheets } from "@/lib/notes-gif.server";

/** A busy moving picture with a see-through corner. */
const movie = (width: number, height: number, count: number, delay = 40) => Array.from({ length: count }, (_, i) => {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4;
    pixels[p] = (x * 3 + i * 9) & 255; pixels[p + 1] = (y * 5 + i * 4) & 255; pixels[p + 2] = (x * y + i * 31) & 255;
    pixels[p + 3] = x < width / 8 && y < height / 8 ? 0 : 255;
  }
  return { pixels, delay };
});
const read = (gif: Uint8Array) => { const g = parseGIF(new Uint8Array(gif).buffer); return { g, frames: decompressFrames(g, true) }; };

// The pretend browser in tests has no File.arrayBuffer. Real ones do.
if (!File.prototype.arrayBuffer) {
  File.prototype.arrayBuffer = function (this: File) {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result as ArrayBuffer); r.onerror = () => reject(r.error); r.readAsArrayBuffer(this); });
  };
}

describe("GIF profile pictures", () => {
  it("turns a GIF that was refused into one that can be checked, and it still moves", async () => {
    const big = writeGif(movie(480, 270, 60), 480, 270);
    expect(() => gifReviewFrames(big)).toThrow();
    expect(() => gifReviewSheets(big)).toThrow();
    for (const [kind, most] of [["avatar", 36], ["background", 16]] as const) {
      const made = await fitBytes(big, kind), { g, frames } = read(made);
      expect(made.length).toBeLessThan(2 * 1024 * 1024);
      expect(frames).toHaveLength(most);
      expect(g.lsd.width / g.lsd.height).toBeCloseTo(480 / 270, 1);
      expect(frames.reduce((n, f) => n + f.delay, 0)).toBeGreaterThan(2300);
      expect(frames.reduce((n, f) => n + f.delay, 0)).toBeLessThan(2500);
      expect(frames[0]!.patch[3]).toBe(0);
      expect(gifReviewSheets(made)).toHaveLength(4);
    }
  }, 60_000);

  it("puts every different frame on a sheet, in full", () => {
    const colors = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255], [255, 255, 255], [0, 0, 0], [90, 0, 0], [0, 90, 0], [0, 90, 0]];
    const frames = colors.map(([r, g, b]) => { const pixels = new Uint8Array(16); for (let i = 0; i < 16; i += 4) pixels.set([r!, g!, b!, 255], i); return { pixels, delay: 100 }; });
    const sheets = gifReviewSheets(writeGif(frames, 2, 2)).map((s) => decode(s));
    expect(sheets.map((s) => [s.width, s.height])).toEqual([[6, 6], [2, 2]]);
    const seen = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => { const p = (Math.floor(n / 3) * 2 * 6 + (n % 3) * 2) * 3; return Array.from(sheets[0]!.data.slice(p, p + 3)); });
    expect(seen).toEqual(colors.slice(0, 9));
    expect(Array.from(sheets[1]!.data.slice(0, 3))).toEqual([0, 90, 0]);
  });

  it("refuses to check more frames than it can look at", () => {
    expect(() => gifReviewSheets(writeGif(movie(8, 8, 37), 8, 8))).toThrow();
    expect(gifReviewSheets(writeGif(movie(8, 8, 36), 8, 8))).toHaveLength(4);
  });

  it("keeps the speed when it drops frames", () => {
    const kept = chooseFrames([500, ...Array(99).fill(20)], 36);
    expect(kept.length).toBeLessThanOrEqual(36);
    expect(kept[0]).toEqual({ index: 0, delay: expect.any(Number) });
    expect(kept.reduce((n, k) => n + k.delay, 0)).toBe(2480);
  });

  it("leaves other pictures alone, and says so when a file is broken", async () => {
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], "a.jpg", { type: "image/jpeg" });
    expect(await fitGif(jpg, "avatar")).toBe(jpg);
    const gif = await fitGif(new File([writeGif(movie(300, 300, 5), 300, 300) as BlobPart], "x.GIF", { type: "" }), "avatar");
    expect([gif.name, gif.type]).toEqual(["picture.gif", "image/gif"]);
    await expect(fitGif(new File(["GIF89a nope"], "b.gif", { type: "image/gif" }), "avatar")).rejects.toThrow(/GIF/);
  });
});
