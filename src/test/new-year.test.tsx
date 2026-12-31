import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NewYearCard, NewYearMidnight, NewYearSky } from "@/components/NewYear";
import { clockParts, midnightMoment, newYearOn, secondsLeft, setFireworks } from "@/lib/new-year";
import { addUp, recapRows } from "@/lib/recap";

const where = vi.hoisted(() => ({ path: "/" }));
vi.mock("@/components/Composer", () => ({ Composer: () => <p>composer</p> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>, useRouterState: () => where.path }));

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); where.path = "/"; setFireworks(true); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("only December 31 and January 1 count, on this phone's clock", () => {
  expect(newYearOn(new Date(2026, 11, 30, 23, 59, 59))).toBeNull();
  expect(newYearOn(new Date(2026, 11, 31))).toBe("eve");
  expect(newYearOn(new Date(2027, 0, 1, 23, 59, 59))).toBe("day");
  expect(newYearOn(new Date(2027, 0, 2))).toBeNull();
  expect(newYearOn(new Date(2027, 11, 31))).toBeNull();
  expect(clockParts(secondsLeft(new Date(2026, 11, 31, 22, 58, 57)))).toEqual([1, 1, 3]);
  expect([11, 10, 1, 0, -9, -10].map(midnightMoment)).toEqual([null, 10, 1, "2027", "2027", null]);
});

it("counts down to 2027 on any page without a reload, then goes away", () => {
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 45));
  const { container } = render(<NewYearMidnight />);
  expect(container.textContent).toBe("");
  act(() => { vi.advanceTimersByTime(6100); });
  expect(container.textContent).toBe("9");
  act(() => { vi.advanceTimersByTime(9500); });
  expect(screen.getByRole("status").textContent).toBe("Happy New Year");
  expect(screen.getByTestId("fireworks")).toBeTruthy();
  act(() => { vi.advanceTimersByTime(11000); });
  expect(container.textContent).toBe("");
});

it("nothing at midnight when it's turned off", () => {
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 55));
  setFireworks(false);
  const { container } = render(<NewYearMidnight />);
  expect(container.textContent).toBe("");
});

it("the card's button turns the fireworks behind the page off and on", () => {
  vi.setSystemTime(new Date(2026, 11, 31, 12));
  render(<><NewYearSky /><NewYearCard /></>);
  expect(screen.getByTestId("sky")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Turn off fireworks" }));
  expect(screen.queryByTestId("sky")).toBeNull();
  expect(screen.queryByTestId("sparks")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Turn on fireworks" }));
  expect(screen.getByTestId("sky")).toBeTruthy();
});

it("no fireworks behind chats, lives, or any other day", () => {
  vi.setSystemTime(new Date(2026, 11, 31, 12));
  for (const path of ["/messages", "/live/abc", "/auth"]) {
    where.path = path;
    render(<NewYearSky />);
    expect(screen.queryByTestId("sky")).toBeNull();
    cleanup();
  }
  where.path = "/";
  vi.setSystemTime(new Date(2027, 0, 2));
  render(<NewYearSky />);
  expect(screen.queryByTestId("sky")).toBeNull();
});

it("the card changes at midnight and is gone on the 2nd", () => {
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 58));
  render(<NewYearCard />);
  expect(screen.getByRole("timer")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "See your 2026" })).toBeNull();
  act(() => { vi.advanceTimersByTime(3000); });
  expect(screen.getByRole("heading", { name: "Happy New Year" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Set off fireworks" }));
  expect(screen.getByTestId("fireworks")).toBeTruthy();
  fireEvent.click(screen.getByText("Happy New Year", { selector: "p" }));
  expect(screen.queryByTestId("fireworks")).toBeNull();
  vi.setSystemTime(new Date(2027, 0, 2, 0, 0, 1));
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.queryByRole("heading")).toBeNull();
});

it("adds up a year without counting your own likes", () => {
  const posts = [
    { id: "a", created_at: "2026-06-10T12:00:00Z", hashtags: ["archive"] },
    { id: "b", created_at: "2026-12-10T12:00:00Z", hashtags: ["skate", "archive"] },
    { id: "c", created_at: "2026-12-12T12:00:00Z", hashtags: null },
  ];
  const sums = addUp("me", posts, [["me", "x"], ["x", "y"], []]);
  expect(sums).toEqual({ fits: 3, likes: 3, topTag: "archive", bestMonth: "December" });
  const r = { username: "mar", joined: "2026-07-15T12:00:00Z", followers: 1, ...sums };
  expect(recapRows(r)).toEqual([["Fits", "3"], ["Likes", "3"], ["Followers", "1"], ["Top tag", "#archive"], ["Biggest month", "December"], ["Here since", "July"]]);
  expect(recapRows({ ...r, fits: 0, topTag: null }).map((x) => x[0])).toEqual(["Followers", "First fit", "Here since"]);
});
