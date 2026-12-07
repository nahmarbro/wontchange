import { decode } from "fast-png";
import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readBackgroundForReview } from "@/lib/chat-background-review.server";
import {
  belongsToBackgroundOwner,
  CHAT_BACKGROUND_MAX_BYTES,
  chatBackgroundPath,
  checkBackgroundFile,
} from "@/lib/chat-backgrounds";

const me = "11111111-1111-1111-1111-111111111111";
const other = "22222222-2222-2222-2222-222222222222";
const object = "33333333-3333-3333-3333-333333333333";

it("only accepts background objects inside the owner's own folder", () => {
  expect(belongsToBackgroundOwner(`${me}/${object}.gif`, me)).toBe(true);
  expect(belongsToBackgroundOwner(`${other}/${object}.gif`, me)).toBe(false);
  expect(belongsToBackgroundOwner(`${me}/../${other}/${object}.png`, me)).toBe(false);
  expect(belongsToBackgroundOwner(`${me}/${object}.webp`, me)).toBe(false);
  expect(belongsToBackgroundOwner(`${me}/${object}.gif/extra`, me)).toBe(false);
  expect(belongsToBackgroundOwner(`${me}/${object}.jpg`, "")).toBe(false);
});

it("builds owner-scoped upload paths and rejects unsupported or oversized files", () => {
  expect(chatBackgroundPath(me, "image/gif", object)).toBe(`${me}/${object}.gif`);
  expect(chatBackgroundPath(me, "image/jpeg", object)).toBe(`${me}/${object}.jpg`);
  expect(() => chatBackgroundPath(me, "image/webp", object)).toThrow();
  expect(belongsToBackgroundOwner(chatBackgroundPath(me, "image/png"), me)).toBe(true);
  expect(checkBackgroundFile({ type: "image/gif", size: 1000 })).toBeNull();
  expect(checkBackgroundFile({ type: "image/svg+xml", size: 1000 })).toMatch(/JPG, PNG or GIF/);
  expect(checkBackgroundFile({ type: "image/png", size: 0 })).toMatch(/empty/);
  expect(checkBackgroundFile({ type: "image/png", size: CHAT_BACKGROUND_MAX_BYTES + 1 })).toMatch(/2 MB/);
});

const signature = [137, 80, 78, 71, 13, 10, 26, 10];
function chunk(type: string, payload: number[] = []) {
  return [0, 0, 0, payload.length, ...Array.from(type, (letter) => letter.charCodeAt(0)), ...payload, 0, 0, 0, 0];
}
function dbWith(bytes: Uint8Array, type: string) {
  const blob = { size: bytes.length, type, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  const download = vi.fn().mockResolvedValue({ data: blob, error: null });
  return { db: { storage: { from: () => ({ download }) } } as unknown as SupabaseClient, download };
}

it("sends every GIF frame, and still images, to safety review", async () => {
  const gif = Uint8Array.from(atob("R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBCgABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7"), (c) => c.charCodeAt(0));
  const frames = await readBackgroundForReview(dbWith(gif, "image/gif").db, `${me}/${object}.gif`);
  expect(frames).toHaveLength(2);
  expect(frames[0]?.url.startsWith("data:image/png;base64,")).toBe(true);
  const firstFrame = Uint8Array.from(atob(frames[0]!.url.split(",")[1]!), (c) => c.charCodeAt(0));
  expect(Array.from(decode(firstFrame).data.slice(0, 4))).toEqual([255, 0, 0, 255]);
  const still = Uint8Array.from([...signature, ...chunk("IEND")]);
  expect(await readBackgroundForReview(dbWith(still, "image/png").db, `${me}/${object}.png`)).toHaveLength(1);
});

it("refuses animation disguised as a still, truncated GIFs and unreadable files", async () => {
  const animated = Uint8Array.from([...signature, ...chunk("acTL", [0, 0, 0, 2]), ...chunk("IEND")]);
  await expect(readBackgroundForReview(dbWith(animated, "image/png").db, `${me}/${object}.png`)).rejects.toThrow(/still JPG or PNG/);
  await expect(readBackgroundForReview(dbWith(new TextEncoder().encode("GIF89a0000000000"), "image/gif").db, `${me}/${object}.gif`)).rejects.toThrow(/GIF/);
  const failing = { storage: { from: () => ({ download: async () => ({ data: null, error: new Error("denied") }) }) } } as unknown as SupabaseClient;
  await expect(readBackgroundForReview(failing, `${me}/${object}.png`)).rejects.toThrow(/Could not read/);
});
