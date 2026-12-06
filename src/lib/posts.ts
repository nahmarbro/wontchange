import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { FEED_PAGE_SIZE, getFeed, getProfileExtras, getStories, getTrendingTags } from "./posts.functions";

export const feedQuery = (opts: { tag?: string; username?: string } = {}) =>
  queryOptions({ queryKey: ["feed", opts.tag ?? "", opts.username ?? ""], queryFn: () => getFeed({ data: opts }) });
export const pagedFeedQuery = () =>
  infiniteQueryOptions({
    queryKey: ["feed", "paginated"],
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getFeed({ data: { lookAhead: true, ...(pageParam ? { before: pageParam } : {}) } }),
    getNextPageParam: (page) => {
      const lastPost = page[FEED_PAGE_SIZE - 1];
      if (page.length > FEED_PAGE_SIZE && lastPost) {
        return { createdAt: lastPost.created_at, id: lastPost.id };
      }
    },
    select: (data) => ({ ...data, pages: data.pages.map((page) => page.slice(0, FEED_PAGE_SIZE)) }),
  });

export const storiesQuery = (username?: string) =>
  queryOptions({ queryKey: ["stories", username ?? ""], queryFn: () => getStories({ data: username ? { username } : {} }) });
export const trendingQuery = () => queryOptions({ queryKey: ["trending"], queryFn: () => getTrendingTags() });
export const profileExtrasQuery = (username: string) =>
  queryOptions({ queryKey: ["profile-extras", username], queryFn: () => getProfileExtras({ data: { username } }) });
