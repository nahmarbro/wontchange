import { expect, it } from "vitest";
import { contrast, readableColors } from "@/lib/readable-colors";

const card = "#1c1c1c";
it("leaves colours alone when they can be read", () => {
  const own = { bg: "#ffd6e8", fg: "#3b0a2a", card: "#ffffff" };
  expect(readableColors(own)).toEqual(own);
  expect(readableColors({ bg: "#000000", fg: "#f40013", card }).fg).toBe("#f40013");
});
it("swaps text that disappears into the background colour", () => {
  expect(readableColors({ bg: "#333333", fg: "#000000", card })).toEqual({ bg: "#333333", fg: "#f5f5f5", card });
  expect(readableColors({ bg: "#ffd6e8", fg: "#ff9ade", card: "#222222" })).toEqual({ bg: "#ffd6e8", fg: "#111111", card: "#f5f5f5" });
});
it("goes by the picture when there is one, and keeps panels readable too", () => {
  const dark = readableColors({ bg: "#ffffff", fg: "#111111", card: "#ffffff" }, [10, 10, 20]);
  expect(dark.fg).toBe("#f5f5f5");
  for (const panel of [dark.bg, dark.card]) expect(contrast(dark.fg, panel)).toBeGreaterThan(4.5);
  expect(readableColors({ bg: "#111111", fg: "#f5f5f5", card }, [250, 250, 250]).fg).toBe("#111111");
});
it("ignores anything that isn't a plain hex colour", () => {
  expect(readableColors({ bg: "red", fg: "#000000", card }).fg).toBe("#000000");
});
