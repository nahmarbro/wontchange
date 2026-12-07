import { queryOptions } from "@tanstack/react-query";
import { getFitOfWeek, getFitWinner } from "./fit.functions";

const DAY = 24 * 60 * 60 * 1000;

/** The leaderboard looks at the last 7 days; the "winner" is the top fit of the last full Monday-to-Sunday week (UTC). */
export function fitWindows(now = new Date()) {
  const thisMonday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  thisMonday.setUTCDate(thisMonday.getUTCDate() - ((thisMonday.getUTCDay() + 6) % 7));
  return {
    board: { from: new Date(now.getTime() - 7 * DAY), to: new Date(now.getTime() + 60_000) },
    lastWeek: { from: new Date(thisMonday.getTime() - 7 * DAY), to: thisMonday },
  };
}

export const MIN_FIT_RATINGS = 3;
export const fitOfWeekQuery = () => queryOptions({ queryKey: ["fit", "board"], queryFn: () => getFitOfWeek(), staleTime: 5 * 60_000 });
export const fitWinnerQuery = () => queryOptions({ queryKey: ["fit", "winner"], queryFn: () => getFitWinner(), staleTime: 60 * 60_000, retry: false });
