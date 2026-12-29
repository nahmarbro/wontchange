import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/live-sounds", async (original) => ({ ...(await original<typeof import("@/lib/live-sounds")>()), getSound: vi.fn(async () => ({})) }));
import { HeardSounds } from "@/lib/live-heard";
import { getSound } from "@/lib/live-sounds";
import { setLivePrefs } from "@/lib/live-prefs";

let nodes: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[], levels: { gain: { value: number } }[], state: string;
beforeEach(() => {
  nodes = []; levels = []; state = "running"; vi.mocked(getSound).mockClear();
  vi.stubGlobal("AudioContext", class {
    destination = {}; get state() { return state; } resume = async () => undefined; close = async () => undefined;
    createBufferSource() { const n = { start: vi.fn(), stop: vi.fn(), connect: vi.fn() }; nodes.push(n); return n; }
    createGain() { const g = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }; levels.push(g); return g; }
  });
});
afterEach(() => { vi.unstubAllGlobals(); setLivePrefs({ people: {}, speakerVolume: 100 }); });

it("plays a sound at the volume you gave that person, and stops it when they do", async () => {
  setLivePrefs({ people: { nova: 50 } });
  const heard = new HeardSounds("me");
  await heard.hear({ by: "nova", sound: "horn", loud: 0.6 });
  expect(nodes[0]!.start).toHaveBeenCalledOnce();
  expect(levels[0]!.gain.value).toBeCloseTo(0.3);
  await heard.hear({ by: "zed", sound: null });
  expect(nodes[0]!.stop).not.toHaveBeenCalled();
  await heard.hear({ by: "nova", sound: null });
  expect(nodes[0]!.stop).toHaveBeenCalledOnce();
  heard.close();
});
it("ignores made-up sounds, and a phone that can't make sound yet", async () => {
  const heard = new HeardSounds("me");
  await heard.hear({ by: "nova", sound: "made-up" });
  await heard.hear({ by: "nova", sound: "mine", url: "javascript:alert(1)" });
  expect(getSound).not.toHaveBeenCalled();
  state = "suspended";
  await heard.hear({ by: "nova", sound: "horn" });
  expect(nodes).toHaveLength(0);
  heard.close();
});
