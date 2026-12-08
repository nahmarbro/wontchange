import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
/** Feeds stay fresh for a minute: going back and forth between pages is instant and the signed media links stay the same, so browsers reuse the images they already have. Posting and deleting invalidate them. */
export const FEED_STALE_MS = 60_000;
import { getFriendStories } from "./close-friends.functions";
import { FEED_PAGE_SIZE, getAppAnnouncement, getFeed, getProfileExtras, getStories, getTrendingTags } from "./posts.functions";

export const feedQuery = (opts: { tag?: string; username?: string } = {}) =>
  queryOptions({ queryKey: ["feed", opts.tag ?? "", opts.username ?? ""], staleTime: FEED_STALE_MS, queryFn: () => getFeed({ data: opts }) });
/** Explore: pages through every published post (optionally one hashtag), newest first. */
export const exploreFeedQuery = (tag = "", words = "") =>
  infiniteQueryOptions({
    queryKey: ["feed", "explore", tag, words],
    staleTime: FEED_STALE_MS,
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getFeed({ data: { ...(tag ? { tag } : {}), ...(words ? { q: words } : {}), ...(pageParam ? { before: pageParam } : {}) } }),
    getNextPageParam: (page) => {
      const lastPost = page.at(-1);
      if (page.length === FEED_PAGE_SIZE && lastPost) return { createdAt: lastPost.created_at, id: lastPost.id };
    },
  });
export const pagedFeedQuery = () =>
  infiniteQueryOptions({
    queryKey: ["feed", "paginated"],
    staleTime: FEED_STALE_MS,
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
export const friendStoriesQuery = (userId: string) =>
  queryOptions({ queryKey: ["friend-stories", userId], enabled: !!userId, staleTime: 30_000, queryFn: () => getFriendStories() });
export const trendingQuery = () => queryOptions({ queryKey: ["trending"], queryFn: () => getTrendingTags() });
export const profileExtrasQuery = (username: string) =>
  queryOptions({ queryKey: ["profile-extras", username], queryFn: () => getProfileExtras({ data: { username } }) });

export const appAnnouncementQuery = () =>
  queryOptions({ queryKey: ["app-announcement"], queryFn: () => getAppAnnouncement(), refetchInterval: 30_000 });
