import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { FEED_PAGE_SIZE, getAppAnnouncement, getFeed, getProfileExtras, getStories, getTrendingTags } from "./posts.functions";

export const feedQuery = (opts: { tag?: string; username?: string } = {}) =>
  queryOptions({ queryKey: ["feed", opts.tag ?? "", opts.username ?? ""], queryFn: () => getFeed({ data: opts }) });
/** Explore: pages through every published post (optionally one hashtag), newest first. */
export const exploreFeedQuery = (tag = "") =>
  infiniteQueryOptions({
    queryKey: ["feed", "explore", tag],
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getFeed({ data: { ...(tag ? { tag } : {}), ...(pageParam ? { before: pageParam } : {}) } }),
    getNextPageParam: (page) => {
      const lastPost = page.at(-1);
      if (page.length === FEED_PAGE_SIZE && lastPost) return { createdAt: lastPost.created_at, id: lastPost.id };
    },
  });
export const pagedFeedQuery = () =>
  infiniteQueryOptions({
    queryKey: ["feed", "paginated"],
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getFeed({ data: pageParam ? { before: pageParam } : {} }),
    getNextPageParam: (page) => {
      const lastPost = page.at(-1);
      if (page.length === FEED_PAGE_SIZE && lastPost) {
        return { createdAt: lastPost.created_at, id: lastPost.id };
      }
    },
  });

export const storiesQuery = (username?: string) =>
  queryOptions({ queryKey: ["stories", username ?? ""], queryFn: () => getStories({ data: username ? { username } : {} }) });
export const trendingQuery = () => queryOptions({ queryKey: ["trending"], queryFn: () => getTrendingTags() });
export const profileExtrasQuery = (username: string) =>
  queryOptions({ queryKey: ["profile-extras", username], queryFn: () => getProfileExtras({ data: { username } }) });

export const appAnnouncementQuery = () =>
  queryOptions({ queryKey: ["app-announcement"], queryFn: () => getAppAnnouncement(), refetchInterval: 30_000 });
