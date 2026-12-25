import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SongClip } from "@/components/SongClip";
import { SongPill } from "@/components/SongPill";
import { CLIP_SECONDS, clipEnded, cutMp3 } from "@/lib/song-clip";

const at = new WeakMap<HTMLMediaElement, number>();
let pause: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "currentTime", "get").mockImplementation(function (this: HTMLMediaElement) { return at.get(this) ?? 0; });
  vi.spyOn(HTMLMediaElement.prototype, "currentTime", "set").mockImplementation(function (this: HTMLMediaElement, t: number) { at.set(this, t); });
  URL.createObjectURL = () => "blob:song"; URL.revokeObjectURL = () => undefined;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// 128 kbps, 44.1 kHz: 417 bytes and 1152 samples a frame. Byte 4 onward says which frame it is.
const FRAME = 417, EACH = 1152 / 44100;
const mp3 = (seconds: number, front: number[] = []) => {
  const count = Math.round(seconds / EACH), out = new Uint8Array(front.length + count * FRAME);
  out.set(front);
  for (let i = 0; i < count; i++) out.set([0xff, 0xfb, 0x90, 0x00, i >> 8, i & 255], front.length + i * FRAME);
  return out;
};
const which = (b: Uint8Array) => (b[4]! << 8) | b[5]!;

it("cuts thirty seconds out of an MP3, from where you picked", () => {
  const clip = cutMp3(mp3(200), 60)!;
  expect(clip.length % FRAME).toBe(0);
  expect((clip.length / FRAME) * EACH).toBeGreaterThan(CLIP_SECONDS - 0.1);
  expect((clip.length / FRAME) * EACH).toBeLessThanOrEqual(CLIP_SECONDS + 0.05);
  expect(which(clip) * EACH).toBeCloseTo(60, 1);
});
it("skips the cover and tags in front, never runs past the end, and keeps short songs whole", () => {
  const tag = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20, ...new Array(20).fill(7)];
  expect(which(cutMp3(mp3(100, tag), 0)!)).toBe(0);
  expect((cutMp3(mp3(100), 95)!.length / FRAME) * EACH).toBeGreaterThan(CLIP_SECONDS - 0.1);
  expect(cutMp3(mp3(12), 0)!.length).toBe(mp3(12).length);
});
it("leaves files that aren't MP3s to the phone", () => {
  expect(cutMp3(new Uint8Array(5000), 0)).toBeNull();
  expect(cutMp3(new Uint8Array(3), 0)).toBeNull();
});
it("says when a clip is over and goes back to the start", () => {
  const player = document.createElement("audio");
  player.currentTime = 29; expect(clipEnded(player)).toBe(false);
  player.currentTime = 30.1; expect(clipEnded(player)).toBe(true);
  expect(player.currentTime).toBe(0);
});
it("stops a profile song at thirty seconds, even one uploaded before this", () => {
  const { container } = render(<SongPill url="https://x/song.mp3" title="Song" art={null} />);
  const player = container.querySelector("audio")!;
  Object.defineProperty(player, "duration", { value: 214 });
  fireEvent.loadedMetadata(player);
  fireEvent.click(screen.getByRole("button", { name: "Song controls" }));
  expect(screen.getByText("0:30")).toBeInTheDocument();
  pause.mockClear();
  player.currentTime = 20; fireEvent.timeUpdate(player);
  expect(pause).not.toHaveBeenCalled();
  player.currentTime = 90; fireEvent.timeUpdate(player);
  expect(pause).toHaveBeenCalled();
  expect(player.currentTime).toBe(0);
});
it("lets you pick your part of a long song, and doesn't ask about a short one", () => {
  const onStart = vi.fn(), file = new File(["x"], "song.mp3");
  const { container } = render(<SongClip file={file} start={0} onStart={onStart} />);
  const player = container.querySelector("audio")!;
  expect(screen.queryByRole("slider")).toBeNull();
  Object.defineProperty(player, "duration", { value: 200 });
  fireEvent.loadedMetadata(player);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "45" } });
  expect(onStart).toHaveBeenCalledWith(45);
});
