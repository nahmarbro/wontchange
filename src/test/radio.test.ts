import { describe, expect, it } from "vitest";
import { canAdd, crossfade, needsJump, parseRadioLink, pause, playsTogether, queueOrder, resume, skipsNeeded, spotAt } from "@/lib/radio";

describe("radio links", () => {
  it("reads every kind of YouTube link as the same video", () => {
    for (const link of ["https://www.youtube.com/watch?v=abcdefghi_1&list=PL1", "youtu.be/abcdefghi_1?t=9", "https://music.youtube.com/watch?v=abcdefghi_1", "https://m.youtube.com/shorts/abcdefghi_1"])
      expect(parseRadioLink(link)).toEqual({ source: "youtube", videoId: "abcdefghi_1", url: "https://www.youtube.com/watch?v=abcdefghi_1" });
  });
  it("takes single songs from SoundCloud and Spotify", () => {
    expect(parseRadioLink("https://soundcloud.com/artist/song?si=1")?.source).toBe("soundcloud");
    expect(parseRadioLink("https://open.spotify.com/intl-de/track/abc123")?.source).toBe("spotify");
  });
  it("refuses everything else", () => {
    for (const link of ["", "hello", "https://youtube.com.evil.com/watch?v=abcdefghi_1", "http://youtu.be/abcdefghi_1", "https://youtube.com/watch?v=short", "https://youtube.com/@artist", "https://soundcloud.com/artist/sets/mix", "https://open.spotify.com/playlist/abc", "javascript:alert(1)"])
      expect(parseRadioLink(link)).toBeNull();
  });
  it("never plays Spotify for the whole room", () => { expect(playsTogether("spotify")).toBe(false); expect(playsTogether("youtube")).toBe(true); });
});

describe("radio queue and clock", () => {
  it("puts the most votes first, then whoever was first", () => {
    expect(queueOrder([{ id: "a", votes: 1, at: 1 }, { id: "b", votes: 3, at: 9 }, { id: "c", votes: 3, at: 2 }]).map((i) => i.id)).toEqual(["c", "b", "a"]);
  });
  it("limits songs each and works out skips", () => {
    expect(canAdd([{ by: "me" }, { by: "me" }], "me", 2)).toBe(false);
    expect(canAdd([{ by: "me" }, { by: "me" }], "me", null)).toBe(true);
    expect([skipsNeeded(0), skipsNeeded(1), skipsNeeded(5)]).toEqual([1, 1, 3]);
  });
  it("carries on from the same spot after a pause", () => {
    const paused = pause({ startedAt: 1000, pausedAt: null }, 11_000);
    expect(spotAt(paused, 50_000)).toBe(10);
    expect(spotAt(resume(paused, 50_000), 55_000)).toBe(15);
    expect(needsJump(10, 11)).toBe(false); expect(needsJump(10, 12)).toBe(true);
  });
  it("keeps the crossfade equally loud", () => {
    for (const s of [0, 0.3, 0.5, 1]) { const [a, b] = crossfade(s); expect(a * a + b * b).toBeCloseTo(1); }
  });
});
