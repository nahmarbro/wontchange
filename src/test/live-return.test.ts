import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveMedia, type LiveApi, type SentTrack, type TrackKind } from "@/lib/live-media";

/** Every track asked for gets the next line, the way the server hands them out. */
let lines: { mid: string; receiver: { track: { kind: string; id: string } } }[];
let parts: Record<string, string>;
beforeEach(() => {
  vi.useFakeTimers(); lines = [];
  vi.stubGlobal("RTCPeerConnection", class extends EventTarget { connectionState = "connected"; getTransceivers() { return lines; } close() {} });
  vi.stubGlobal("MediaStream", class { constructor(private t: { kind: string }[] = []) {} getTracks() { return this.t; } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const receive = vi.fn(async (_id: string, kinds?: TrackKind[]) => ({ sdp: null, tracks: (kinds ?? []).map((kind): SentTrack => { const mid = String(lines.length); lines.push({ mid, receiver: { track: { kind: kind === "video" ? "video" : "audio", id: `${kind}-${parts[kind]}` } } }); return { mid, kind, part: parts[kind]! }; }) }));
const setup = (more: Partial<LiveApi> = {}) => {
  receive.mockClear();
  const onStream = vi.fn(), onLost = vi.fn(), stop = vi.fn(async (_mids: string[]) => undefined);
  const media = new LiveMedia({ open: async () => undefined, send: async () => ({ sdp: "" }), finish: async () => undefined, receive, stop, ...more }, { onStream, onLost });
  const see = async (now: Record<string, string> | null) => { if (now) parts = now; media.want([{ id: "p", key: now ? Object.values(now).join() : null, parts: now ?? {} }]); await vi.advanceTimersByTimeAsync(10); };
  const shown = () => { const s = onStream.mock.lastCall?.[1] as { getTracks(): { id: string }[] } | null; return s?.getTracks().map((t) => t.id) ?? null; };
  return { media, onStream, onLost, stop, see, shown };
};

it("fetches only what changed, and keeps the old picture until the new one is there", async () => {
  const { see, shown, stop, onStream } = setup();
  await see({ audio: "a1", video: "v1" });
  expect(shown()).toEqual(["audio-a1", "video-v1"]);
  await see({ audio: "a1", video: "v2" });
  expect(receive).toHaveBeenLastCalledWith("p", ["video"]);
  expect(shown()).toEqual(["audio-a1", "video-v2"]);
  expect(stop).toHaveBeenCalledWith(["1"]);
  expect(onStream.mock.calls.every(([, stream]) => stream)).toBe(true);
  await see({ audio: "a1", video: "v2" });
  expect(receive).toHaveBeenCalledTimes(2);
});
it("leaves a shared screen alone while the person sharing comes back", async () => {
  const { see, shown } = setup();
  await see({ audio: "a1", video: "phone" });
  await see({ video: "phone" }); // their page is connecting again
  expect(shown()).toEqual(["video-phone"]);
  await see({ audio: "a2", video: "phone" });
  expect(shown()).toEqual(["audio-a2", "video-phone"]);
  expect(receive.mock.calls.filter(([, kinds]) => kinds?.includes("video"))).toHaveLength(1);
});
it("holds the last picture for a moment when somebody reconnects, then lets go", async () => {
  const { media, see, shown } = setup();
  await see({ video: "v1" });
  await see(null);
  expect(shown()).toEqual(["video-v1"]);
  await vi.advanceTimersByTimeAsync(9000); await see(null);
  expect(shown()).toBeNull();
  await see({ video: "v1" });
  media.want([]);
  expect(shown()).toBeNull(); // gone from the panel is gone at once
});
it("never drops everybody because one person can't be reached", async () => {
  const { see, onLost } = setup({ receive: async () => { throw new Error("The live connection had a problem."); } });
  for (let i = 0; i < 6; i++) { await see({ video: "v1" }); await vi.advanceTimersByTimeAsync(4100); }
  expect(onLost).not.toHaveBeenCalled();
});
