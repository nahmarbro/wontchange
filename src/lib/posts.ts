import { infiniteQueryOptions, queryOptions, type InfiniteData } from "@tanstack/react-query";
import type { FeedPost } from "./posts.server";
/** Feeds stay fresh for a minute: going back and forth between pages is instant and the signed media links stay the same, so browsers reuse the images they already have. Posting and deleting invalidate them. */
export const FEED_STALE_MS = 60_000;
import { getFriendStories } from "./close-friends.functions";
import { FEED_PAGE_SIZE, getAppAnnouncement, getFeed, getPinnedPosts, getProfileExtras, getSpotlight, getStories, getTrendingTags } from "./posts.functions";

/** Paged feeds ask for one post more than they show, so "load older" only appears when there is something older. */
const nextPage = (page: FeedPost[]) => {
  const last = page[FEED_PAGE_SIZE - 1];
  return page.length > FEED_PAGE_SIZE && last ? { createdAt: last.created_at, id: last.id } : undefined;
};
const withoutExtra = <P>(data: InfiniteData<FeedPost[], P>) => ({ ...data, pages: data.pages.map((page) => page.slice(0, FEED_PAGE_SIZE)) });

export const feedQuery = (opts: { tag?: string; username?: string } = {}) =>
  queryOptions({ queryKey: ["feed", opts.tag ?? "", opts.username ?? ""], staleTime: FEED_STALE_MS, queryFn: () => getFeed({ data: opts }) });
/** Explore: pages through every published post (optionally one hashtag), newest first. */
export const exploreFeedQuery = (tag = "", words = "") =>
  infiniteQueryOptions({
    queryKey: ["feed", "explore", tag, words],
    staleTime: FEED_STALE_MS,
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getFeed({ data: { lookAhead: true, ...(tag ? { tag } : {}), ...(words ? { q: words } : {}), ...(pageParam ? { before: pageParam } : {}) } }),
    getNextPageParam: nextPage, select: withoutExtra,
  });
export const pagedFeedQuery = () =>
  infiniteQueryOptions({
    queryKey: ["feed", "paginated"],
    staleTime: FEED_STALE_MS,
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getFeed({ data: { lookAhead: true, ...(pageParam ? { before: pageParam } : {}) } }),
    getNextPageParam: nextPage, select: withoutExtra,
  });

export const pinnedPostQuery = () => queryOptions({ queryKey: ["feed", "pinned"], staleTime: FEED_STALE_MS, retry: false, queryFn: () => getPinnedPosts() });
export const spotlightQuery = () => queryOptions({ queryKey: ["spotlight"], staleTime: 5 * 60_000, retry: false, queryFn: () => getSpotlight() });
export const storiesQuery = (username?: string) =>
  queryOptions({ queryKey: ["stories", username ?? ""], queryFn: () => getStories({ data: username ? { username } : {} }) });
export const friendStoriesQuery = (userId: string) =>
  queryOptions({ queryKey: ["friend-stories", userId], enabled: !!userId, staleTime: 30_000, queryFn: () => getFriendStories() });
export const trendingQuery = () => queryOptions({ queryKey: ["trending"], queryFn: () => getTrendingTags() });
export const profileExtrasQuery = (username: string) =>
  queryOptions({ queryKey: ["profile-extras", username], queryFn: () => getProfileExtras({ data: { username } }) });

export const appAnnouncementQuery = () =>
  queryOptions({ queryKey: ["app-announcement"], queryFn: () => getAppAnnouncement(), refetchInterval: 30_000 });
