import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DAILY_PROMPTS, WEEKLY_PROMPTS, dailyChallenge, timeLeft, weeklyChallenge } from "@/lib/challenges";

const getFeed = vi.hoisted(() => vi.fn());
vi.mock("@/lib/posts.functions", () => ({ getFeed, FEED_PAGE_SIZE: 60, getAppAnnouncement: vi.fn(), getProfileExtras: vi.fn(), getStories: vi.fn(), getTrendingTags: vi.fn() }));
vi.mock("@/components/PostCard", () => ({ PostCard: ({ post }: { post: { id: string; caption: string } }) => <article>{post.caption}</article> }));
vi.mock("@tanstack/react-router", async (orig) => ({ ...(await orig<object>()), Link: ({ children, params }: { children: React.ReactNode; params?: { tag?: string } }) => <a href={`/tag/${params?.tag ?? ""}`}>{children}</a>, createFileRoute: () => (o: object) => o }));

it("tags are plain lowercase hashtags and unique", () => {
  for (const list of [DAILY_PROMPTS, WEEKLY_PROMPTS]) {
    expect(new Set(list.map((p) => p.tag)).size).toBe(list.length);
    for (const p of list) expect(p.tag).toMatch(/^[a-z0-9_]{1,40}$/);
  }
});

it("the daily prompt changes at UTC midnight and everyone sees the same one", () => {
  const a = dailyChallenge(new Date("2026-12-07T01:00:00Z"));
  const b = dailyChallenge(new Date("2026-12-07T23:59:00Z"));
  const c = dailyChallenge(new Date("2026-12-08T00:00:00Z"));
  expect(b.tag).toBe(a.tag);
  expect(c.tag).not.toBe(a.tag);
  expect(a.endsAt.toISOString()).toBe("2026-12-08T00:00:00.000Z");
});

it("the weekly prompt runs Monday to Sunday and ends on the next Monday", () => {
  const mon = weeklyChallenge(new Date("2026-12-07T00:00:00Z"));
  const sun = weeklyChallenge(new Date("2026-12-13T23:59:00Z"));
  const next = weeklyChallenge(new Date("2026-12-14T00:00:00Z"));
  expect(sun.tag).toBe(mon.tag);
  expect(next.tag).not.toBe(mon.tag);
  expect(mon.endsAt.toISOString()).toBe("2026-12-14T00:00:00.000Z");
});

it("formats the time left", () => {
  const now = new Date("2026-12-07T10:00:00Z");
  expect(timeLeft(new Date("2026-12-07T10:30:00Z"), now)).toBe("30m left");
  expect(timeLeft(new Date("2026-12-07T15:00:00Z"), now)).toBe("5h left");
  expect(timeLeft(new Date("2026-12-09T13:00:00Z"), now)).toBe("2d 3h left");
  expect(timeLeft(new Date("2026-12-07T09:00:00Z"), now)).toBe("0m left");
});

it("shows the prompt, the hashtag and the entries for a challenge", async () => {
  getFeed.mockResolvedValue([{ id: "1", caption: "my fit #x" }]);
  const { ChallengeCard } = await import("@/routes/challenges");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ChallengeCard challenge={dailyChallenge(new Date("2026-12-07T10:00:00Z"))} /></QueryClientProvider>);
  expect(await screen.findByText("my fit #x")).toBeInTheDocument();
  expect(screen.getByLabelText("daily challenge")).toHaveTextContent("1 entry");
  expect(getFeed).toHaveBeenCalledWith({ data: { tag: dailyChallenge(new Date("2026-12-07T10:00:00Z")).tag } });
});

it("keeps tomorrow's challenge a surprise until you peek", async () => {
  const { Tomorrow } = await import("@/routes/challenges");
  const next = dailyChallenge(new Date("2026-12-08T10:00:00Z"));
  render(<Tomorrow challenge={next} />);
  expect(screen.queryByText(next.title)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Peek at tomorrow/ }));
  expect(screen.getByText(next.title)).toBeInTheDocument();
});
