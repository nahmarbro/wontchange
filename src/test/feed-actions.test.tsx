import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/post-lookups", () => ({ postCounts: async () => ({ comments: 3, ratings: 2, average: 8.25 }) }));
vi.mock("@/components/SaveToBoard", () => ({ SaveToBoard: () => <p>boards</p> }));
vi.mock("@/components/wontchange-v6-social", () => ({ CommentsSection: () => <p>all comments</p>, OutfitRating: () => <p>slider</p> }));
import { FeedActions } from "@/components/FeedActions";
import { ago } from "@/lib/ago";

const show = (userId: string | null) => render(<QueryClientProvider client={new QueryClient()}><FeedActions postId="p" userId={userId} author={{ id: "a", username: "mar" }} live like={<i>like</i>} more={<button type="button">Report</button>} /></QueryClientProvider>);

it("keeps a post tidy and opens one part at a time", async () => {
  show("me");
  fireEvent.click(await screen.findByLabelText("Comments (3)"));
  expect(screen.getByText("all comments")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/8\.3 out of 10|8\.2 out of 10/));
  expect(screen.getByText("slider")).toBeInTheDocument();
  expect(screen.queryByText("all comments")).toBeNull();
  fireEvent.click(screen.getByLabelText("More"));
  fireEvent.click(screen.getByLabelText("More"));
  expect(screen.queryByText("Report")).toBeNull();
});
it("only offers comments to people who aren't signed in", async () => {
  show(null);
  expect(await screen.findByLabelText("Comments (3)")).toBeInTheDocument();
  expect(screen.queryByLabelText("More")).toBeNull();
  expect(screen.queryByLabelText("Save to a board")).toBeNull();
});
it("says how long ago in a few letters", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  expect(["2026-12-23T11:59:40Z", "2026-12-23T11:55:00Z", "2026-12-23T09:00:00Z", "2026-12-21T12:00:00Z", "nope"].map((t) => ago(t, now))).toEqual(["now", "5m", "3h", "2d", ""]);
  expect(ago("2026-12-01T12:00:00Z", now)).toBe("Dec 1");
});
