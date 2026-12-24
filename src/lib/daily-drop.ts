/** One photo theme a day, the same for everyone, worked out from the UTC date. */
export const DROPS = [
  "Your shoes right now", "Something older than you", "The best thing in your closet", "Your view right now", "One color, head to toe", "Your bag, emptied out", "Something you made",
  "The last thing you bought", "Your room, no cleaning first", "Denim", "Something with a story", "Your lunch", "All black", "What's on your wall", "Your lucky thing", "Layers",
  "Something you'd never sell", "Your street", "Thrift find", "Your hands", "How you listen to music", "Mirror fit", "Something shiny", "A detail people miss", "Your comfort fit",
  "Something yellow", "Your desk", "Hats", "What's in your pocket", "A fit from this week", "Something broken you kept",
] as const;
export const dropFor = (day: string) => DROPS[Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % DROPS.length]!;
export type Drop = { id: string; user_id: string; username: string; photo: string; mine: boolean; can_remove: boolean };
export type DropToday = { day: string; mine: string | null; count: number; /** Null until yours is in. */ drops: Drop[] | null };
