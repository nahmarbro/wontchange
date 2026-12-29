import { afterEach, expect, it, vi } from "vitest";
import { isBlack, LiveMedia } from "@/lib/live-media";

afterEach(() => { vi.unstubAllGlobals(); });

it("tells a black picture from a still one", () => {
  expect(isBlack({ bytes: 0, frames: 0 }, { bytes: 0, frames: 0 })).toBe(true); // never showed anything
  expect(isBlack({ bytes: 100, frames: 5 }, { bytes: 900, frames: 5 })).toBe(true); // arrives, can't be drawn
  expect(isBlack({ bytes: 100, frames: 5 }, { bytes: 100, frames: 5 })).toBe(false); // a screen where nothing moves
  expect(isBlack({ bytes: 100, frames: 5 }, { bytes: 900, frames: 9 })).toBe(false);
});

it("asks again for a picture stuck on black, a few times at most, and leaves a good one alone", async () => {
  const stats = { type: "inbound-rtp", bytesReceived: 0, framesDecoded: 0 };
  class FakePc extends EventTarget {
    connectionState = "connected";
    getTransceivers() { return [{ mid: "0", receiver: { track: { kind: "video" }, getStats: async () => new Map([["a", stats]]) } }]; }
    close() {}
  }
  vi.stubGlobal("RTCPeerConnection", FakePc);
  vi.stubGlobal("MediaStream", class {});
  const receive = vi.fn(async () => ({ sdp: null, tracks: [{ mid: "0", kind: "video" as const }] })), stop = vi.fn(async () => undefined), onStream = vi.fn();
  const media = new LiveMedia({ open: async () => undefined, send: async () => ({ sdp: "" }), finish: async () => undefined, receive, stop }, { onStream, onLost: vi.fn() });
  const want = async () => { media.want([{ id: "p", key: "k" }]); await media.open(); };
  try {
    await want();
    for (let i = 0; i < 3; i++) await media.look();
    expect(onStream).toHaveBeenLastCalledWith("p", null);
    await want();
    expect(receive).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledWith(["0"]);
    for (let round = 0; round < 6; round++) { for (let i = 0; i < 3; i++) await media.look(); await want(); }
    expect(receive).toHaveBeenCalledTimes(4); // three fresh starts, then it stops trying
    // Somebody else, whose picture is fine.
    media.want([{ id: "q", key: "k" }]); await media.open();
    const asked = receive.mock.calls.length;
    for (let i = 0; i < 6; i++) { stats.framesDecoded += 20; stats.bytesReceived += 900; await media.look(); }
    media.want([{ id: "q", key: "k" }]); await media.open();
    expect(receive).toHaveBeenCalledTimes(asked);
  } finally { media.close(); }
});
