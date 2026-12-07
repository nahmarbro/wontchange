import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PostVideo } from "@/components/PostVideo";
import { exploreFeedQuery, feedQuery, FEED_STALE_MS, pagedFeedQuery } from "@/lib/posts";

afterEach(() => vi.unstubAllGlobals());

it("keeps every feed fresh for a minute so revisits are instant and media links stay stable", () => {
  expect(FEED_STALE_MS).toBe(60_000);
  expect(feedQuery().staleTime).toBe(FEED_STALE_MS);
  expect(feedQuery({ tag: "fit" }).staleTime).toBe(FEED_STALE_MS);
  expect(exploreFeedQuery().staleTime).toBe(FEED_STALE_MS);
  expect(pagedFeedQuery().staleTime).toBe(FEED_STALE_MS);
});

it("does not download a video until it is near the screen, then loads its first frame", () => {
  const callbacks: IntersectionObserverCallback[] = [];
  const options: (IntersectionObserverInit | undefined)[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) { callbacks.push(cb); options.push(o); }
    observe() {}
    disconnect() {}
  });
  const view = render(<PostVideo url="/clip.mp4" />);
  const video = view.container.querySelector("video")!;
  expect(video).toHaveAttribute("preload", "none");
  expect(options[0]?.rootMargin).toBe("800px 0px");
  act(() => callbacks[0]([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
  expect(video).toHaveAttribute("preload", "none");
  act(() => callbacks[0]([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
  expect(video).toHaveAttribute("preload", "metadata");
});

it("still loads normally where the browser cannot tell what is on screen", () => {
  vi.stubGlobal("IntersectionObserver", undefined);
  const view = render(<PostVideo url="/clip.mp4" />);
  expect(view.container.querySelector("video")).toHaveAttribute("preload", "metadata");
});
