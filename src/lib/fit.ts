import { queryOptions } from "@tanstack/react-query";
import { getFitOfWeek, getFitWins } from "./fit.functions";

const DAY = 24 * 60 * 60 * 1000;

/** Monday 00:00 UTC of the week containing `date`. */
export function mondayOf(date: Date) {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday;
}

/** The leaderboard looks at the last 7 days; the "winner" is the top fit of the last full Monday-to-Sunday week (UTC). */
export function fitWindows(now = new Date()) {
  const thisMonday = mondayOf(now);
  return {
    board: { from: new Date(now.getTime() - 7 * DAY), to: new Date(now.getTime() + 60_000) },
    lastWeek: { from: new Date(thisMonday.getTime() - 7 * DAY), to: thisMonday },
  };
}

/** Start dates (YYYY-MM-DD, newest first) of the last `count` finished weeks. */
export function recentWeekStarts(now: Date, count: number) {
  const monday = mondayOf(now).getTime();
  return Array.from({ length: count }, (_, i) => new Date(monday - (i + 1) * 7 * DAY).toISOString().slice(0, 10));
}

export function weekWindow(weekStart: string) {
  const from = new Date(`${weekStart}T00:00:00.000Z`);
  return { from, to: new Date(from.getTime() + 7 * DAY) };
}

export function weekLabel(weekStart: string) {
  return `Week of ${new Date(`${weekStart}T00:00:00.000Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

export type FitWin = {
  weekStart: string;
  userId: string;
  username: string;
  postId: string | null;
  average: number;
  total: number;
  /** This member's 1st, 2nd, 3rd... win, counted from their first one. */
  number: number;
};

/** Every win gets its own crown colour, so a member's crowns tell their wins apart at a glance. */
export const CROWN_COLORS = ["#F5B301", "#C0C7D1", "#E8836B", "#2FBF8F", "#4DA3FF", "#A06BFF", "#FF7A1A", "#1CC7C7", "#E5405E", "#9ACD32"] as const;
export const crownColor = (number: number) => CROWN_COLORS[(Math.max(1, number) - 1) % CROWN_COLORS.length];

export const MIN_FIT_RATINGS = 3;
/** A winner keeps their crown either way, but a low score next to it isn't much of a prize. */
export const showScore = (average: number) => average >= 5;
export const fitOfWeekQuery = () => queryOptions({ queryKey: ["fit", "board"], queryFn: () => getFitOfWeek(), staleTime: 5 * 60_000 });
/** All wins ever recorded, newest week first. */
export const fitWinsQuery = () => queryOptions({ queryKey: ["fit", "wins"], queryFn: () => getFitWins(), staleTime: 60 * 60_000, retry: false });
