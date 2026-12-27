import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VoiceSettings } from "@/components/DeviceSettings";
import { VoiceMixer } from "@/lib/live-mixer";
import { DEFAULT_PREFS, livePrefs, setLivePrefs } from "@/lib/live-prefs";
import { turnDown } from "@/lib/turn-down";

const made: FakeContext[] = [];
class FakeContext extends EventTarget {
  state = "suspended"; destination = {}; gains: { gain: { value: number } }[] = []; plugged: unknown[] = [];
  mixed = { id: "mixed" }; out = { stream: { id: "quieter", getAudioTracks: () => [this.mixed] } };
  constructor() { super(); made.push(this); }
  createGain() { const g = { gain: { value: 1 }, connect: (to: unknown) => { this.plugged.push(to); }, disconnect: vi.fn() }; this.gains.push(g); return g; }
  createMediaStreamSource() { return { connect: vi.fn(), disconnect: vi.fn() }; }
  createMediaStreamDestination() { return this.out; }
  resume = vi.fn(async () => undefined); close = vi.fn(async () => undefined);
  go(state: string) { this.state = state; this.dispatchEvent(new Event("statechange")); }
}
const see = (state: string) => vi.spyOn(document, "visibilityState", "get").mockReturnValue(state as DocumentVisibilityState);
beforeEach(() => {
  made.length = 0; setLivePrefs(DEFAULT_PREFS);
  vi.stubGlobal("AudioContext", FakeContext); vi.stubGlobal("MediaStream", class {});
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Mobile");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); setLivePrefs(DEFAULT_PREFS); });

it("plays a quieter copy while the phone allows it, and the plain sound when it doesn't", () => {
  const use = vi.fn(), down = turnDown({} as MediaStream, 0.3, use), ctx = made[0]!;
  expect(use).toHaveBeenLastCalledWith(null);
  ctx.go("running");
  expect(use).toHaveBeenLastCalledWith(ctx.out.stream);
  expect(ctx.gains[0]!.gain.value).toBe(0.3);
  down.set(0.1);
  expect(ctx.gains[0]!.gain.value).toBe(0.1);
  ctx.go("interrupted");
  expect(use).toHaveBeenLastCalledWith(null);
  expect(ctx.plugged).not.toContain(ctx.destination);
  down.close();
  expect(ctx.close).toHaveBeenCalled();
});
it("turns a phone's mic down, and never leaves it silent in the background", () => {
  const changed = vi.fn(), mixer = new VoiceMixer(changed), mic = { id: "mic" } as MediaStreamTrack;
  expect(mixer.track(mic)).toBe(mic);
  setLivePrefs({ micVolume: 40 });
  expect(mixer.track(mic)).toMatchObject({ id: "mixed" });
  const ctx = made[0]!;
  expect(ctx.gains[0]!.gain.value).toBe(0.4);
  see("hidden"); ctx.go("interrupted");
  expect(changed).toHaveBeenCalled();
  expect(mixer.track(mic)).toBe(mic);
  ctx.go("running");
  expect(mixer.track(mic)).toMatchObject({ id: "mixed" });
  mixer.close();
});
it("shows the volume sliders on phones", () => {
  render(<VoiceSettings people={[{ user_id: "a", username: "sam" }]} />);
  fireEvent.change(screen.getByRole("slider", { name: /Mic volume/ }), { target: { value: "50" } });
  fireEvent.change(screen.getByRole("slider", { name: /Headphone volume/ }), { target: { value: "30" } });
  fireEvent.change(screen.getByRole("slider", { name: /@sam/ }), { target: { value: "20" } });
  expect(livePrefs()).toMatchObject({ micVolume: 50, speakerVolume: 30, people: { a: 20 } });
});
