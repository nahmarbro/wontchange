import { useQuery } from "@tanstack/react-query";
import { fitWinnerQuery } from "@/lib/fit";

/** A small crown for last week's Fit of the week winner. Renders nothing for anyone else, or while loading or on error. */
export function FitCrown({ userId, className = "" }: { userId: string; className?: string }) {
  const winner = useQuery(fitWinnerQuery());
  if (winner.data?.userId !== userId) return null;
  return (
    <span role="img" aria-label="Fit of the week winner" title="Fit of the week winner" className={className}>
      👑
    </span>
  );
}
