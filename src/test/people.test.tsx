import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, params, to: _to, draggable: _d, ...p }: { children: React.ReactNode; params?: Record<string, string>; to: string; draggable?: boolean }) => <a {...p} href={`/${Object.values(params ?? {})[0]}`}>{children}</a> }));
vi.mock("@/components/ProfileBits", () => ({ VerifiedBadge: () => null }));
vi.mock("@/components/OwnerName", () => ({ OwnerName: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
const h = vi.hoisted(() => ({ live: null as string | null }));
vi.mock("@/lib/live-dock", () => ({ useLiveDock: () => ({ id: h.live }) }));
vi.mock("@/lib/posts", () => ({ profileExtrasQuery: (username: string) => ({ queryKey: ["profile-extras", username], queryFn: async () => ({ music_url: `https://x.test/${username}.mp3` }) }) }));
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { colorOf, PeopleGrid, PeoplePile, todaysOrder } from "@/components/PeopleWall";
import type { Profile } from "@/lib/profiles";

const person = (id: string, more: Partial<Profile> = {}) => ({ id, username: id, display_name: "", bio: "", avatar_url: `https://x.test/${id}.jpg`, verified: false, suspended: false, theme_accent: "#4da3ff", music_path: null, music_title: "", created_at: "2026-12-01", ...more }) as Profile;
const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>;
const three = [person("mar"), person("yutta"), person("veil")];

it("throws the top person and shows the next, and follows whoever is on top", () => {
  vi.useFakeTimers();
  const toggle = vi.fn();
  render(wrap(<PeoplePile members={three} follow={{ ids: new Set(["yutta"]), toggle }} />));
  fireEvent.click(screen.getByLabelText("Follow mar"));
  expect(toggle).toHaveBeenCalledWith("mar");
  fireEvent.click(screen.getByLabelText("Next person"));
  act(() => { vi.advanceTimersByTime(300); });
  expect(screen.getByLabelText("Open yutta's profile")).toBeInTheDocument();
  expect(screen.getByLabelText("Unfollow yutta")).toHaveAttribute("aria-pressed", "true");
  vi.useRealTimers();
});
it("keeps one order all day, and only puts people with a picture in the pile", () => {
  const all = [...three, person("blank", { avatar_url: null })];
  const names = (day: string) => todaysOrder(all, day).map((m) => m.id);
  expect(names("2026-12-23")).toEqual(names("2026-12-23"));
  expect(names("2026-12-23").sort()).toEqual(["mar", "veil", "yutta"]);
});
it("shows who's live, never offers to follow yourself, and hides following when signed out", () => {
  const { unmount } = render(<PeopleGrid members={three} live={{ veil: "room" }} follow={{ ids: new Set(), toggle: vi.fn() }} me="mar" />);
  expect(screen.getByLabelText("Watch veil live")).toHaveAttribute("href", "/room");
  expect(screen.queryByLabelText("Follow mar")).toBeNull();
  expect(screen.getByLabelText("Follow yutta")).toBeInTheDocument();
  unmount();
  render(<PeopleGrid members={three} live={{}} follow={null} />);
  expect(screen.queryByLabelText("Follow yutta")).toBeNull();
});
it("doesn't use a color that would disappear into the page", () => {
  expect(colorOf({ theme_accent: "#000000" })).toBe("#f43f8e");
  expect(colorOf({ theme_accent: "#4da3ff" })).toBe("#4da3ff");
});
it("plays the top person's song while the pile is on screen, stops when you scroll down, and stays quiet in a live", async () => {
  let scroll = (_ratio: number) => {};
  vi.stubGlobal("IntersectionObserver", class { constructor(cb: (e: { intersectionRatio: number }[]) => void) { scroll = (intersectionRatio) => cb([{ intersectionRatio }]); } observe() {} disconnect() {} });
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) { this.dispatchEvent(new Event("play")); });
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { this.dispatchEvent(new Event("pause")); });
  const singers = [person("yutta", { music_path: "s", music_status: "approved" }), person("mar", { music_path: "s", music_status: "pending" })];
  const { container, unmount } = render(wrap(<PeoplePile members={singers} follow={null} />));
  await screen.findByLabelText("Play yutta's song");
  expect(play).not.toHaveBeenCalled();
  act(() => scroll(1));
  expect(await screen.findByLabelText("Turn off yutta's song")).toBeInTheDocument();
  expect(container.querySelector("audio")).toHaveAttribute("src", "https://x.test/yutta.mp3");
  act(() => scroll(0.2));
  expect(await screen.findByLabelText("Play yutta's song")).toBeInTheDocument();
  // A song a moderator hasn't approved never plays.
  act(() => scroll(1));
  fireEvent.click(screen.getByLabelText("Next person"));
  await waitFor(() => expect(screen.getByLabelText("Open mar's profile")).toBeInTheDocument());
  expect(screen.queryByLabelText(/mar's song/)).toBeNull();
  expect(pause).toHaveBeenCalled();
  unmount(); play.mockClear(); h.live = "room";
  render(wrap(<PeoplePile members={singers} follow={null} />));
  act(() => scroll(1));
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(screen.queryByLabelText(/yutta's song/)).toBeNull();
  expect(play).not.toHaveBeenCalled();
  h.live = null; vi.unstubAllGlobals(); play.mockRestore(); pause.mockRestore();
});
