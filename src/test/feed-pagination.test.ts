import { describe, expect, it, vi } from "vitest";
import type { FeedPost } from "@/lib/posts.server";
import { getFeed } from "@/lib/posts.functions";
import { pagedFeedQuery } from "@/lib/posts";

vi.mock("@/lib/posts.functions", () => ({
  FEED_PAGE_SIZE: 60,
  getFeed: vi.fn(),
}));

describe("feed pagination", () => {
  it("passes the final post's timestamp and ID to the next request", async () => {
    const options = pagedFeedQuery();
    const last = {
      id: "6db49a11-2869-48de-9456-aa443d3c549d",
      created_at: "2026-12-06T11:30:12.184031+00:00",
    } as FeedPost;
    const page = [...Array<FeedPost>(60).fill(last), { ...last, id: "extra" }];
    const cursor = options.getNextPageParam(page, [page], undefined, [undefined]);
    expect(cursor).toEqual({ createdAt: last.created_at, id: last.id });
    const query = options.queryFn!;
    await query({ pageParam: cursor } as Parameters<typeof query>[0]);
    expect(getFeed).toHaveBeenCalledWith({ data: { lookAhead: true, before: cursor } });
  });

  it("stops when there is no extra post", () => {
    const { getNextPageParam } = pagedFeedQuery();
    expect(getNextPageParam([], [[]], undefined, [undefined])).toBeUndefined();
    const shortPage = Array<FeedPost>(60).fill({} as FeedPost);
    expect(getNextPageParam(shortPage, [shortPage], undefined, [undefined])).toBeUndefined();
  });
});
