import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { micOptions, VoiceSettings } from "@/components/DeviceSettings";
import { DEFAULT_PREFS, livePrefs, setLivePrefs } from "@/lib/live-prefs";

const on = (agent: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
const people = [{ user_id: "a", username: "sam" }];
beforeEach(() => setLivePrefs(DEFAULT_PREFS));
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLivePrefs(DEFAULT_PREFS); });

it("only offers iPhones what works there, and always keeps their echo cancellation on", () => {
  on("iPhone Mobile"); setLivePrefs({ echo: false });
  render(<VoiceSettings people={people} />);
  expect(screen.queryAllByRole("slider")).toHaveLength(0);
  expect(screen.queryByRole("switch", { name: "Echo cancellation" })).toBeNull();
  expect(screen.getByText(/volume buttons/)).toBeTruthy();
  expect(micOptions(livePrefs()).echoCancellation).toBe(true);
});
it("keeps headphone volume on Android and everything on computers", () => {
  on("Android Mobile");
  const { unmount } = render(<VoiceSettings people={people} />);
  expect(screen.getAllByRole("slider")).toHaveLength(2);
  unmount(); on("Windows Chrome");
  render(<VoiceSettings people={people} />);
  expect(screen.getAllByRole("slider")).toHaveLength(3);
  setLivePrefs({ echo: false });
  expect(micOptions(livePrefs()).echoCancellation).toBe(false);
});
it("puts everything back with one button", () => {
  on("Windows Chrome"); setLivePrefs({ speakerVolume: 0, people: { a: 0 }, mic: "old", camera: "mine" });
  render(<VoiceSettings people={people} />);
  fireEvent.click(screen.getByRole("button", { name: "Reset voice settings" }));
  expect(livePrefs()).toEqual({ ...DEFAULT_PREFS, camera: "mine" });
  expect(screen.queryByRole("button", { name: "Reset voice settings" })).toBeNull();
});
