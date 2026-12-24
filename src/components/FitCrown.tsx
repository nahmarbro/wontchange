import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { crownColor, fitWinsQuery, recentWeekStarts, weekLabel, type FitWin } from "@/lib/fit";

/** A tiny drawn crown, like a verification badge. Each win has its own colour. */
export function CrownIcon({ color, className = "size-4", label }: { color: string; className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <path d="M3 18.5 4.6 7.2l4.7 4.6L12 4.5l2.7 7.3 4.7-4.6L21 18.5Z" fill={color} stroke="rgba(0,0,0,.35)" strokeWidth="1" strokeLinejoin="round" />
      <rect x="3" y="19.5" width="18" height="2.4" rx="1.2" fill={color} stroke="rgba(0,0,0,.35)" strokeWidth="1" />
      <circle cx="4.6" cy="6.4" r="1.4" fill="#fff" opacity=".9" />
      <circle cx="12" cy="3.9" r="1.4" fill="#fff" opacity=".9" />
      <circle cx="19.4" cy="6.4" r="1.4" fill="#fff" opacity=".9" />
    </svg>
  );
}

/** A member's wins, oldest first. Empty while loading, on error, or for anyone who has never won. */
export function useFitWins(userId: string): FitWin[] {
  const wins = useQuery(fitWinsQuery());
  return (wins.data ?? []).filter((w) => w.userId === userId).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Did they win the week that just ended? They keep the tag until the next winner, on Monday. */
export const isChampion = (wins: FitWin[], now = new Date()) => wins.some((w) => w.weekStart === recentWeekStarts(now, 1)[0]);

/** Worn on a profile for the week after winning. */
export function ChampionTag({ userId }: { userId: string }) {
  if (!isChampion(useFitWins(userId))) return null;
  return <Link to="/fit" className="inline-flex items-center gap-1 rounded-full bg-[#ffc21a] px-2.5 py-1 text-xs font-bold text-black"><CrownIcon color="#ffffff" className="size-4" />This week's best fit</Link>;
}

/** Compact: the latest crown plus "x3" when there are several. Used beside names on posts. */
export function FitCrown({ userId, className = "" }: { userId: string; className?: string }) {
  const mine = useFitWins(userId);
  const latest = mine.at(-1);
  if (!latest) return null;
  const champion = isChampion(mine);
  const title = `Fit of the week winner · ${mine.length} ${mine.length === 1 ? "win" : "wins"} · latest: ${weekLabel(latest.weekStart)}`;
  return (
    <span className={`inline-flex shrink-0 items-center gap-0.5 ${champion ? "rounded-full bg-[#ffc21a] px-1.5 py-0.5 text-black" : ""} ${className}`} title={title} role="img" aria-label={title}>
      <CrownIcon color={champion ? "#ffffff" : crownColor(latest.number)} className="size-3.5" />
      {champion && <span className="text-[10px] font-bold">Best fit</span>}
      {mine.length > 1 && <span className="text-[10px] font-bold">×{mine.length}</span>}
    </span>
  );
}

/** Profile: every crown, each in its own colour and labelled with the week it was won. */
export function FitCrownRow({ userId }: { userId: string }) {
  const mine = useFitWins(userId);
  if (!mine.length) return null;
  return (
    <section aria-label="Fit of the week wins" className="mt-3">
      <p className="text-xs font-bold tracking-wider">
        FIT OF THE WEEK · {mine.length} {mine.length === 1 ? "WIN" : "WINS"}
      </p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {mine.map((w) => (
          <li key={w.weekStart} title={`${weekLabel(w.weekStart)} · ${w.average.toFixed(1)} from ${w.total} ratings`}>
            <CrownIcon color={crownColor(w.number)} className="size-6" label={`Fit of the week winner, ${weekLabel(w.weekStart)}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}
