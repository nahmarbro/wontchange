import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceCallPeer } from "../lib/voice-call-peer";
function fixture() {
  const track = { enabled: true, stop: vi.fn() };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  const mediaDescriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  const peer = {
    addTrack: vi.fn(), close: vi.fn(),
    createOffer: vi.fn().mockResolvedValue({ type: "offer", sdp: "test" }),
    createAnswer: vi.fn().mockResolvedValue({ type: "answer", sdp: "test" }),
    setLocalDescription: vi.fn().mockResolvedValue(undefined),
    remoteDescription: null as RTCSessionDescriptionInit | null,
    setRemoteDescription: vi.fn(async (description: RTCSessionDescriptionInit) => { peer.remoteDescription = description; }),
    addIceCandidate: vi.fn().mockResolvedValue(undefined),
    ontrack: null, onicecandidate: null, onconnectionstatechange: null,
  };
  const constructor = vi.fn(function () { return peer; });
  vi.stubGlobal("RTCPeerConnection", constructor);
  const call = new VoiceCallPeer(vi.fn(), vi.fn(), vi.fn());
  return { track, stream, getUserMedia, peer, constructor, call, restore: () => {
    call.close();
    if (mediaDescriptor) Object.defineProperty(navigator, "mediaDevices", mediaDescriptor);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  }};
}
let f: ReturnType<typeof fixture> | undefined;
afterEach(() => { f?.restore(); f = undefined; vi.unstubAllGlobals(); });
describe("isolated voice-call transport", () => {
  it("never requests a microphone before start; uses relay only and stops tracks on close", async () => {
    f = fixture();
    expect(f.getUserMedia).not.toHaveBeenCalled();
    const iceServers = [{ urls: "turn:example.invalid", username: "test", credential: "test" }];
    await f.call.start(iceServers);
    expect(f.getUserMedia).toHaveBeenCalledWith({ audio: true, video: false });
    expect(f.constructor).toHaveBeenCalledWith({ iceServers, iceTransportPolicy: "relay" });
    f.call.mute(true); expect(f.track.enabled).toBe(false);
    f.call.mute(false); expect(f.track.enabled).toBe(true);
    f.call.close(); expect(f.track.stop).toHaveBeenCalledOnce();
    expect(f.peer.close).toHaveBeenCalledOnce();
  });
  it("queues ICE candidates until an answer is set", async () => {
    f = fixture();
    await f.call.start();
    await f.call.offer();
    const candidate = { candidate: "test" };
    await f.call.addCandidate(candidate);
    expect(f.peer.addIceCandidate).not.toHaveBeenCalled();
    await f.call.acceptAnswer({ type: "answer", sdp: "test" });
    expect(f.peer.addIceCandidate).toHaveBeenCalledWith(candidate);
  });
  it("handles denied microphone permissions without opening a peer", async () => {
    f = fixture();
    f.getUserMedia.mockRejectedValueOnce(new Error("Permission denied"));
    await expect(f.call.start()).rejects.toThrow("Permission denied");
    expect(f.constructor).not.toHaveBeenCalled();
  });
  it("stops microphone tracks if the call is closed during permission request", async () => {
    f = fixture();
    let resolve!: (stream: typeof f.stream) => void;
    f.getUserMedia.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const pending = f.call.start();
    f.call.close();
    resolve(f.stream);
    await expect(pending).rejects.toThrow("Call ended");
    expect(f.track.stop).toHaveBeenCalledOnce();
    expect(f.constructor).not.toHaveBeenCalled();
  });
});
