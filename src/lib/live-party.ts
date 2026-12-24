/** Rules for the live party games. The server runs these, so nobody's phone ever holds somebody else's secret. */
export const IMPOSTER_WORDS = ["Skatepark", "Thrift store", "Rave", "Airport", "Record store", "Barbershop", "Movie theater", "Beach", "Tattoo shop", "Arcade", "Rooftop", "Subway", "Concert", "Sneaker drop", "Diner", "Photo booth"] as const;
export const IMPOSTER_MIN = 3;

export type ImposterRound = { word: string; imposter: string; players: string[] };
export function dealImposter(players: readonly string[], random: () => number = Math.random): ImposterRound {
  const all = [...new Set(players)];
  if (all.length < IMPOSTER_MIN) throw new Error(`Imposter needs at least ${IMPOSTER_MIN} people on the panel.`);
  return { word: IMPOSTER_WORDS[Math.floor(random() * IMPOSTER_WORDS.length)]!, imposter: all[Math.floor(random() * all.length)]!, players: all };
}
/** What one person is told. People who aren't playing learn nothing. */
export const cardFor = (round: ImposterRound, userId: string): { word: string } | { imposter: true } | null => (!round.players.includes(userId) ? null : userId === round.imposter ? { imposter: true } : { word: round.word });

/** Caught only if they alone have the most votes. Votes for yourself, and from people who aren't playing, don't count. */
export function settleImposter(round: ImposterRound, votes: Readonly<Record<string, string>>): { caught: boolean; winners: string[] } {
  const counts = new Map<string, number>();
  for (const [from, to] of Object.entries(votes)) if (from !== to && round.players.includes(from) && round.players.includes(to)) counts.set(to, (counts.get(to) ?? 0) + 1);
  const most = Math.max(0, ...counts.values()), top = [...counts].filter(([, n]) => n === most).map(([id]) => id);
  const caught = top.length === 1 && top[0] === round.imposter;
  return { caught, winners: caught ? round.players.filter((p) => p !== round.imposter) : [round.imposter] };
}

/** Everyone gets a turn before anyone goes twice. */
export function nextInHotSeat(players: readonly string[], been: readonly string[], random: () => number = Math.random): string | null {
  const all = [...new Set(players)];
  if (!all.length) return null;
  const fresh = all.filter((p) => !been.includes(p)), last = been[been.length - 1];
  const pool = fresh.length ? fresh : all.length > 1 ? all.filter((p) => p !== last) : all;
  return pool[Math.floor(random() * pool.length)]!;
}

/** Taps fill the meter and it drains on its own. A bigger room needs more taps. */
export const HYPE_DRAIN = 4;
export const hypeAfter = (level: number, taps: number, seconds: number, watching: number) => Math.min(100, Math.max(0, level - HYPE_DRAIN * seconds) + (taps * 100) / (20 + 10 * Math.max(1, watching)));

export type Streak = { streak: number; best: number; wins: number };
export const afterGame = (s: Streak, won: boolean): Streak => (won ? { streak: s.streak + 1, best: Math.max(s.best, s.streak + 1), wins: s.wins + 1 } : { ...s, streak: 0 });
