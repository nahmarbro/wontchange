import { decode } from "fast-png";
import { gifReviewFrames } from "@/lib/notes-gif.server";
import { expect, it } from "vitest";
import { isStaticNotePhoto } from "@/lib/notes-photo";

const signature = [137, 80, 78, 71, 13, 10, 26, 10];
function chunk(type: string, payload: number[] = []) {
  return [0, 0, 0, payload.length, ...Array.from(type, (letter) => letter.charCodeAt(0)), ...payload, 0, 0, 0, 0];
}

it("rejects animation hidden behind a PNG name or MIME type", () => {
  expect(isStaticNotePhoto(Uint8Array.from([...signature, ...chunk("IEND")]), "image/png")).toBe(true);
  expect(isStaticNotePhoto(Uint8Array.from([...signature, ...chunk("acTL", [0, 0, 0, 2]), ...chunk("IEND")]), "image/png")).toBe(false);
  expect(isStaticNotePhoto(new TextEncoder().encode("GIF89a0000000"), "image/png")).toBe(false);
  expect(isStaticNotePhoto(Uint8Array.from([...signature, ...chunk("IEND").slice(0, -1)]), "image/png")).toBe(false);
});

it("turns every GIF frame into a still image for review", () => {
  const image = Uint8Array.from(atob("R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBCgABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7"), (byte) => byte.charCodeAt(0));
  const frames = gifReviewFrames(image);
  expect(frames).toHaveLength(2);
  expect(Array.from(decode(frames[0]).data.slice(0, 4))).toEqual([255, 0, 0, 255]);
  expect(Array.from(decode(frames[1]).data.slice(0, 4))).toEqual([0, 0, 255, 255]);
  expect(() => gifReviewFrames(image.slice(0, -1))).toThrow();
});
