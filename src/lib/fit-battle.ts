/** Two fits by different people, chosen at random from the candidates. Returns null if there aren't two different authors. */
export function pickPair<T extends { id: string; user_id: string }>(candidates: T[], random: () => number = Math.random): [T, T] | null {
  if (new Set(candidates.map((c) => c.user_id)).size < 2) return null;
  const pool = [...candidates];
  const take = () => pool.splice(Math.floor(random() * pool.length), 1)[0]!;
  const first = take();
  const rest = pool.filter((c) => c.user_id !== first.user_id);
  const second = rest[Math.floor(random() * rest.length)]!;
  return random() < 0.5 ? [first, second] : [second, first];
}

export const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);
export const yesterdayOf = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
