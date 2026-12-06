import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ChatMedia } from "@/components/wontchange-v64-media";
import type { Client } from "@/components/wontchange-all-in-one";

it("defers renewed video URLs during playback and restores the paused position", async () => {
  vi.useFakeTimers();
  const sign = vi.fn()
    .mockResolvedValueOnce({ data: { signedUrl: "https://example.com/first" } })
    .mockResolvedValueOnce({ data: { signedUrl: "https://example.com/renewed" } })
    .mockResolvedValueOnce({ error: new Error("Permission denied") });
  const client = { storage: { from: () => ({ createSignedUrl: sign }) } } as unknown as Client;
  try {
    render(<ChatMedia client={client} path="private.mp4" kind="video" />);
    await act(async () => {});
    const video = screen.getByLabelText("Shared video") as HTMLVideoElement;
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    video.currentTime = 32;
    await act(async () => vi.advanceTimersByTimeAsync(45000));
    expect(video.src).toBe("https://example.com/first");

    Object.defineProperty(video, "paused", { value: true });
    fireEvent.pause(video);
    expect(video.src).toBe("https://example.com/renewed");
    video.currentTime = 0;
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(32);

    await act(async () => vi.advanceTimersByTimeAsync(45000));
    expect(screen.queryByLabelText("Shared video")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("This attachment is unavailable.");
  } finally {
    vi.useRealTimers();
  }
});
