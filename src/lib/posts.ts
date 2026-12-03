import { queryOptions } from "@tanstack/react-query";
import { getFeed, getProfileExtras, getStories, getTrendingTags } from "./posts.functions";

export const feedQuery = (opts: { tag?: string; username?: string } = {}) =>
  queryOptions({ queryKey: ["feed", opts.tag ?? "", opts.username ?? ""], queryFn: () => getFeed({ data: opts }) });
export const storiesQuery = (username?: string) =>
  queryOptions({ queryKey: ["stories", username ?? ""], queryFn: () => getStories({ data: username ? { username } : {} }) });
export const trendingQuery = () => queryOptions({ queryKey: ["trending"], queryFn: () => getTrendingTags() });
export const profileExtrasQuery = (username: string) =>
  queryOptions({ queryKey: ["profile-extras", username], queryFn: () => getProfileExtras({ data: { username } }) });
