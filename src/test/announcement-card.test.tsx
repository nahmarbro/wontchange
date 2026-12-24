import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AnnouncementCard } from "@/components/AnnouncementCard";
import { readAnnouncement } from "@/lib/announcement";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>, useRouterState: () => "/" }));
afterEach(() => { cleanup(); vi.useRealTimers(); });
const TEXT = "BIG UPDATE\n\nCALLS\nCall your friends.\nVideo too.\n\nMUSIC\n\nA real record player.\n\nThanks for being here.\n\n- mar";

it("reads a title, a part for every line in capitals, and leaves the rest as words", () => {
  expect(readAnnouncement(TEXT)).toEqual({ title: "BIG UPDATE", parts: [
    { title: "CALLS", body: "Call your friends.\nVideo too." },
    { title: "MUSIC", body: "A real record player." },
    { title: null, body: "Thanks for being here." },
    { title: null, body: "- mar" },
  ] });
  expect(readAnnouncement("The new feed is live.")).toEqual({ title: null, parts: [{ title: null, body: "The new feed is live." }] });
});

it("opens into the whole announcement, and closes with Got it or Escape", () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2027, 2, 3));
  const close = vi.fn(), reading = vi.fn();
  render(<AnnouncementCard id="a" text={TEXT} onClose={close} onReading={reading} />);
  expect(screen.queryByText("A real record player.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "See what's new" }));
  expect(reading).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole("dialog", { name: "BIG UPDATE" })).toBeTruthy();
  for (const words of ["A real record player.", "Thanks for being here.", "- mar"]) expect(screen.getByText(words)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Got it" }));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(2);
});
