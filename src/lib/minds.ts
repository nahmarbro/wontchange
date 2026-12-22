export type Person = { id: string; username: string; display_name: string; avatar_url: string | null };
export type Pin = { id: string; body: string; created_at: string };
export type PastPin = Pin & { ended_at: string };
export type ThenNow = { post_id: string; then_text: string; then_at: string; answer: "same" | "changed"; now_text: string | null; now_at: string };
export type ProfileMinds = { pin: Pin | null; past: PastPin[]; minds_changed: number; then_now: ThenNow[] };
export type Argument = { id: string; body: string; created_at: string; author: Person };
export type Take = { id: string; body: string; created_at: string; ended_at: string | null; winning_argument: string | null; changed: boolean; author: Person; arguments: Argument[] };
export type ThenNowPrompt = { post_id: string; caption: string; created_at: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** How long something lasted, in one friendly unit: "3 minutes", "42 days", "2 years". */
export function lasted(from: string, to: string | number | Date = Date.now()): string {
  const minutes = Math.max(0, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / 60_000));
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 60) return plural(days, "day");
  if (days < 730) return plural(Math.floor(days / 30.44), "month");
  return plural(Math.floor(days / 365.25), "year");
}
