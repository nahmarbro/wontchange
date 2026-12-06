import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AppAnnouncementBanner } from "@/components/AppAnnouncementBanner";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: query }));
vi.mock("@/lib/posts", () => ({ appAnnouncementQuery: () => ({}) }));

it("gives readers time and remembers a dismissal on the next visit", async () => {
  vi.useFakeTimers();
  localStorage.clear();
  query.mockReturnValue({
    data: { id: "update-1", text: "The new feed is live.", expiresAt: "2099-01-01T00:00:00Z" },
  });
  try {
    const first = render(<AppAnnouncementBanner />);
    expect(screen.getByText("The new feed is live.")).toBeVisible();
    await act(async () => vi.advanceTimersByTimeAsync(29_999));
    expect(screen.getByText("The new feed is live.")).toBeVisible();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(screen.queryByText("The new feed is live.")).toBeNull();
    first.unmount();
    render(<AppAnnouncementBanner />);
    expect(screen.queryByText("The new feed is live.")).toBeNull();
  } finally {
    vi.useRealTimers();
    localStorage.clear();
  }
});
