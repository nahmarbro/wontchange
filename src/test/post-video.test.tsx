import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PostVideo } from "@/components/PostVideo";

it("autoplays in view with sound, pauses on scroll, and honors a manual pause", () => {
  let notify: IntersectionObserverCallback | undefined;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe() {}
    disconnect() {}
  });
  let paused = true;
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(() => paused);
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) {
    paused = false;
    this.dispatchEvent(new Event("play"));
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    paused = true;
    this.dispatchEvent(new Event("pause"));
  });
  const view = render(<PostVideo url="/clip.mp4" autoPlayInView pauseOutOfView />);
  const video = view.container.querySelector("video")!;
  function setInView(isIntersecting: boolean) {
    act(() => notify?.([{ isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 } as IntersectionObserverEntry], {} as IntersectionObserver));
  }

  setInView(true);
  expect(play).toHaveBeenCalledOnce();
  expect(video.muted).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Mute video" }));
  expect(video.muted).toBe(true);
  fireEvent.volumeChange(video);
  expect(screen.getByRole("button", { name: "Unmute video" })).toBeInTheDocument();

  video.currentTime = 5;
  setInView(false);
  expect(video.paused).toBe(true);
  expect(video.currentTime).toBe(5);
  setInView(true);
  expect(play).toHaveBeenCalledTimes(2);
  act(() => video.pause());
  setInView(false);
  setInView(true);
  expect(play).toHaveBeenCalledTimes(2);

  view.rerender(<PostVideo url="/clip.mp4" pauseOutOfView />);
  setInView(true);
  expect(play).toHaveBeenCalledTimes(2);
  expect(video.currentTime).toBe(5);
  view.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
