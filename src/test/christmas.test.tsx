import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnnouncementCard } from "@/components/AnnouncementCard";
import { ChristmasCard, ChristmasDecor, ChristmasHello, LiveLights } from "@/components/Christmas";
import { canOpen, christmasOn, setDecorations, untilMidnight } from "@/lib/christmas";

let path = "/";
vi.mock("@/components/Composer", () => ({ Composer: ({ startWith }: { startWith?: string }) => <p>composer {startWith}</p> }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>, useRouterState: () => path }));

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setDecorations(true); path = "/"; vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const at = (day: number, hour = 12, min = 0, sec = 0) => vi.setSystemTime(new Date(2026, 11, day, hour, min, sec));

it("only the 24th and 25th count, on this phone's clock", () => {
  expect(christmasOn(new Date(2026, 11, 23, 23, 59, 59))).toBeNull();
  expect(christmasOn(new Date(2026, 11, 24))).toBe("eve");
  expect(christmasOn(new Date(2026, 11, 25, 23, 59, 59))).toBe("day");
  expect(christmasOn(new Date(2026, 11, 26))).toBeNull();
  expect(christmasOn(new Date(2026, 10, 25))).toBeNull();
  expect(christmasOn(new Date(2027, 11, 25))).toBeNull();
  expect(untilMidnight(new Date(2026, 11, 24, 22, 58, 57))).toEqual([1, 1, 3]);
});

it("one gift on Christmas Eve, all of them on Christmas", () => {
  expect(canOpen("eve", [], 1)).toBe(true);
  expect(canOpen("eve", [1], 1)).toBe(true);
  expect(canOpen("eve", [1], 0)).toBe(false);
  expect(canOpen("day", [1], 0)).toBe(true);
});

it("the other gifts unlock at midnight without a reload, and the card is gone on the 26th", () => {
  at(24, 23, 59, 58);
  render(<ChristmasCard />);
  fireEvent.click(screen.getByRole("button", { name: "Yellow gift" }));
  expect(screen.getByText("Put a song on for the whole house.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Pink gift, opens at midnight" }) as HTMLButtonElement).disabled).toBe(true);
  act(() => { vi.advanceTimersByTime(3000); });
  expect(screen.getByRole("heading", { name: "Merry Christmas" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Yellow gift, opened" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Pink gift" }));
  at(26, 0, 0, 1);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.queryByRole("heading")).toBeNull();
});

it("remembers what was opened", () => {
  at(24);
  const first = render(<ChristmasCard />);
  fireEvent.click(screen.getByRole("button", { name: "Green gift" }));
  first.unmount();
  render(<ChristmasCard />);
  expect(screen.getByRole("button", { name: "Green gift, opened" })).toBeTruthy();
});

it("posting is for people who are signed in", () => {
  at(25);
  const out = render(<ChristmasCard />);
  expect(screen.queryByRole("button", { name: "Post your Christmas fit" })).toBeNull();
  out.unmount();
  render(<ChristmasCard userId="me" />);
  expect(screen.getByRole("button", { name: "Post your Christmas fit" })).toBeTruthy();
});

it("snow can be turned off, and stays out of chats and other days", () => {
  at(24);
  const { rerender } = render(<><ChristmasDecor /><ChristmasCard /></>);
  expect(screen.getByTestId("snow")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Turn off snow" }));
  expect(screen.queryByTestId("snow")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Turn on snow" }));
  path = "/messages";
  rerender(<><ChristmasDecor /><ChristmasCard /></>);
  expect(screen.queryByTestId("snow")).toBeNull();
  path = "/"; at(27);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.queryByTestId("snow")).toBeNull();
});

it("says Happy Holidays once when the app opens, on any page, then goes away", () => {
  at(24); path = "/messages";
  const first = render(<ChristmasHello />);
  expect(screen.getByRole("status").textContent).toBe("HappyHolidays");
  act(() => { vi.advanceTimersByTime(3500); });
  expect(screen.queryByRole("status")).toBeNull();
  first.unmount();
  render(<ChristmasHello />);
  expect(screen.queryByRole("status")).toBeNull();
});

it("no greeting after Christmas", () => {
  at(26);
  render(<ChristmasHello />);
  expect(screen.queryByRole("status")).toBeNull();
});

it("lights hang on the live page and inside a live, where they hold still", () => {
  at(24); path = "/live";
  const list = render(<ChristmasDecor />);
  expect(screen.getByTestId("lights").dataset.still).toBe("false");
  list.unmount();
  path = "/live/abc";
  render(<><ChristmasDecor /><LiveLights /></>);
  expect(screen.getByTestId("lights").dataset.still).toBe("true");
  act(() => setDecorations(false));
  expect(screen.queryByTestId("lights")).toBeNull();
});

it("profiles get snow without the lights", () => {
  at(24);
  path = "/u/mar";
  render(<ChristmasDecor />);
  expect(screen.getByTestId("snow")).toBeTruthy();
  expect(screen.queryByTestId("lights")).toBeNull();
});

it("holiday announcements come gift wrapped on Christmas only", () => {
  at(24);
  const text = "HAPPY HOLIDAYS\n\nCALLS\nCall your friends.";
  const plain = render(<AnnouncementCard id="a" text={"HI\n\nCALLS\nCall your friends."} onClose={() => {}} />);
  expect(screen.getByRole("button", { name: "See what's new" })).toBeTruthy();
  plain.unmount();
  const first = render(<AnnouncementCard id="a" text={text} onClose={() => {}} />);
  expect(screen.getByRole("button", { name: "Unwrap it" })).toBeTruthy();
  first.unmount();
  at(26);
  render(<AnnouncementCard id="a" text={text} onClose={() => {}} />);
  expect(screen.getByRole("button", { name: "See what's new" })).toBeTruthy();
});
