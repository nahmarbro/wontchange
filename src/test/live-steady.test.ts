import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepLinks } from "@/lib/stable-links";
import { LiveMedia, type LiveApi } from "@/lib/live-media";

const link = (path: string, minutes: number, n = 0) => `https://db.test/storage/v1/object/sign/media/${path}?token=a.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + minutes * 60, n }))}.b`;
it("keeps a picture's link while it still works, so phones don't download it again", () => {
  const old = [{ id: "1", media_url: link("a.jpg", 60) }, { id: "2", media_url: link("b.jpg", 5) }];
  const next = [{ id: "1", media_url: link("a.jpg", 61, 1) }, { id: "2", media_url: link("b.jpg", 61, 1) }, { id: "3", media_url: link("c.jpg", 61) }];
  const kept = keepLinks(old, next) as typeof next;
  expect(kept[0]).toBe(old[0]);
  expect(kept[1]!.media_url).toBe(next[1]!.media_url);
  expect(kept).toHaveLength(3);
  expect(keepLinks(undefined, next)).toEqual(next);
});

class Pc extends EventTarget { connectionState = "new"; close() {} }
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("RTCPeerConnection", Pc); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const api = (more: Partial<LiveApi>): LiveApi => ({ open: async () => ({}), send: async () => ({ sdp: "" }), receive: async () => ({ sdp: null, tracks: [] }), finish: async () => ({}), stop: async () => ({}), ...more });

it("tries a connection again after the first try failed, instead of failing forever", async () => {
  const open = vi.fn().mockRejectedValueOnce(new Error("no")).mockResolvedValue({}), receive = vi.fn(async () => ({ sdp: null, tracks: [] }));
  const media = new LiveMedia(api({ open, receive }), { onStream: () => {}, onLost: () => {} });
  media.want([{ id: "p", key: "k" }]);
  await vi.advanceTimersByTimeAsync(4100);
  media.want([{ id: "p", key: "k" }]);
  await vi.advanceTimersByTimeAsync(10);
  expect(open).toHaveBeenCalledTimes(2);
  expect(receive).toHaveBeenCalledTimes(1);
});
it("starts over when connecting to people keeps failing or never answers", async () => {
  const lost = vi.fn(), media = new LiveMedia(api({ receive: () => new Promise(() => undefined) }), { onStream: () => {}, onLost: lost });
  for (let i = 0; i < 3; i++) { media.want([{ id: "p", key: "k" }]); await vi.advanceTimersByTimeAsync(12_000 + 4100); }
  expect(lost).toHaveBeenCalledTimes(1);
});
