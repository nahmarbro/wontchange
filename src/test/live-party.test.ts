import { describe, expect, it } from "vitest";
import { afterGame, cardFor, dealImposter, hypeAfter, nextInHotSeat, settleImposter } from "@/lib/live-party";

const round = { word: "Rave", imposter: "c", players: ["a", "b", "c"] };
describe("imposter", () => {
  it("needs three different people", () => { expect(() => dealImposter(["a", "a", "b"])).toThrow(); expect(dealImposter(["a", "b", "c"], () => 0.99).imposter).toBe("c"); });
  it("never tells the imposter or a watcher the word", () => {
    expect(cardFor(round, "a")).toEqual({ word: "Rave" }); expect(cardFor(round, "c")).toEqual({ imposter: true }); expect(cardFor(round, "watcher")).toBeNull();
  });
  it("catches the imposter only with the most votes", () => {
    expect(settleImposter(round, { a: "c", b: "c", c: "a" })).toEqual({ caught: true, winners: ["a", "b"] });
    expect(settleImposter(round, { a: "c", c: "a" })).toEqual({ caught: false, winners: ["c"] });
    expect(settleImposter(round, {}).caught).toBe(false);
  });
  it("ignores votes from people who aren't playing", () => { expect(settleImposter(round, { a: "c", c: "a", x: "c" }).caught).toBe(false); });
});
describe("hot seat, hype and streaks", () => {
  it("gives everyone a turn before anyone goes twice", () => {
    expect(nextInHotSeat(["a", "b"], ["a"])).toBe("b"); expect(nextInHotSeat(["a", "b"], ["a", "b"])).toBe("a");
    expect(nextInHotSeat(["a"], ["a"])).toBe("a"); expect(nextInHotSeat([], [])).toBeNull();
  });
  it("fills with taps, drains with time, and stays between 0 and 100", () => {
    expect(hypeAfter(50, 0, 5, 10)).toBe(30); expect(hypeAfter(0, 0, 60, 10)).toBe(0); expect(hypeAfter(90, 999, 0, 1)).toBe(100);
    expect(hypeAfter(0, 5, 0, 2)).toBeGreaterThan(hypeAfter(0, 5, 0, 50));
  });
  it("keeps your best streak after a loss", () => { expect(afterGame({ streak: 4, best: 4, wins: 9 }, false)).toEqual({ streak: 0, best: 4, wins: 9 }); expect(afterGame({ streak: 4, best: 4, wins: 9 }, true)).toEqual({ streak: 5, best: 5, wins: 10 }); });
});
