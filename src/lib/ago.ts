/** "now", "5m", "3h", "2d", then the date. */
export function ago(when: string, now = Date.now()): string {
  const then = new Date(when), s = (now - then.getTime()) / 1000;
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 604_800) return `${Math.floor(s / 86_400)}d`;
  return then.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(then.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}
