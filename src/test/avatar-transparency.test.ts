import { describe, expect, it } from "vitest";
import { hasTransparentEdges } from "@/lib/avatar-transparency";
describe("avatar cutouts", () => {
  const opaque = () => new Uint8ClampedArray(8 * 8 * 4).fill(255);
  it("keeps opaque pictures circular", () => expect(hasTransparentEdges(opaque(), 8, 8)).toBe(false));
  it("preserves transparent outer backgrounds", () => {
    const pixels = opaque();
    for (let x = 0; x < 8; x++) pixels[x * 4 + 3] = 0;
    expect(hasTransparentEdges(pixels, 8, 8)).toBe(true);
  });
  it("does not treat internal transparency as a cutout", () => {
    const pixels = opaque();
    pixels[(3 * 8 + 3) * 4 + 3] = 0;
    expect(hasTransparentEdges(pixels, 8, 8)).toBe(false);
  });
});
