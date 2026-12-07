import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// The home feed flows posts down balanced columns (Pinterest style) and lets media keep its natural height.
const read = (path: string) => readFileSync(path, "utf8");

it("lays the home feed out in responsive masonry columns", () => {
  const home = read("src/routes/index.tsx");
  expect(home).toMatch(/data-testid="masonry-feed"/);
  expect(home).toMatch(/columns-1 gap-4 sm:columns-2 lg:columns-3/);
  expect(home).toMatch(/<PostCard key=\{p\.id\} post=\{p\} eager=\{i < 3\} feedSound masonry \/>/);
});

it("keeps masonry cards whole and media at natural height, other lists unchanged", () => {
  const card = read("src/components/PostCard.tsx");
  expect(card).toContain("mb-4 break-inside-avoid");
  expect(card).toContain("h-auto max-h-[75dvh] object-contain");
  expect(card).toContain("aspect-[4/5] object-scale-down");
  expect(read("src/components/PostVideo.tsx")).toContain("h-auto max-h-[75dvh] object-contain");
  for (const file of ["src/routes/explore.tsx", "src/routes/tag.$tag.tsx"]) expect(read(file)).not.toContain("masonry");
});
