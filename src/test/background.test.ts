// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, it } from "vitest";
import { getModel, isModel } from "@/lib/segmenter";
import { dress, keyOut, realTrack } from "@/lib/background";
import { setLivePrefs } from "@/lib/live-prefs";

const alpha = (r: number, g: number, b: number, key = "#00b140") => { const px = new Uint8ClampedArray([r, g, b, 255]); keyOut(px, key, 45, 30); return px[3]; };
it("cuts out the screen, even in shadow, and keeps people and clothes", () => {
  expect(alpha(0, 177, 64)).toBe(0);
  expect(alpha(0, 120, 43)).toBe(0);
  for (const [r, g, b] of [[224, 172, 140], [90, 56, 37], [20, 20, 20], [250, 250, 250], [200, 30, 40], [30, 60, 180]] as const) expect(alpha(r, g, b)).toBe(255);
  expect(alpha(0, 71, 187, "#0047bb")).toBe(0);
  expect(alpha(224, 172, 140, "#0047bb")).toBe(255);
});
it("leaves the camera alone when backgrounds are off, and lets go of it when one can't load", async () => {
  let stopped = 0;
  const track = { stop: () => { stopped += 1; } } as unknown as MediaStreamTrack;
  setLivePrefs({ background: "off" });
  expect(await dress(track)).toBe(track);
  expect(realTrack(track)).toBe(track);
  setLivePrefs({ background: "green" });
  await expect(dress(track)).rejects.toThrow("background");
  expect(stopped).toBe(1);
  setLivePrefs({ background: "off" });
});
it("takes only a real model file, and tries the second copy when the first is down", async () => {
  const good = new Uint8Array(60_000); good.set([84, 70, 76, 51], 4);
  const asked: string[] = [];
  const get = (async (url: string) => { asked.push(url); return asked.length === 1 ? { ok: true, arrayBuffer: async () => new TextEncoder().encode("<html>sorry</html>").buffer } : { ok: true, arrayBuffer: async () => good.buffer }; }) as unknown as typeof fetch;
  expect(isModel(await getModel(get))).toBe(true);
  expect(asked).toHaveLength(2);
  await expect(getModel((async () => ({ ok: false })) as unknown as typeof fetch)).rejects.toThrow();
});
it("still has the parts of the person finder the app relies on", async () => {
  const { ImageSegmenter } = await import("@mediapipe/tasks-vision");
  expect(typeof ImageSegmenter.createFromOptions).toBe("function");
  expect(typeof ImageSegmenter.prototype.segmentForVideo).toBe("function");
  const find = createRequire(import.meta.url);
  for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) expect(existsSync(find.resolve(`@mediapipe/tasks-vision/${file}`))).toBe(true);
});
