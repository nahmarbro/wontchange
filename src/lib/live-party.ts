/** Games in lives, the hype meter and win streaks. The database deals and keeps the time (live-games.sql). */
export type Player = { id: string; username: string };
type Base = { id: string; phase: string; round: number; rounds: number; /** Server times, in milliseconds. */ began: number; ends: number; players: Player[]; playing: boolean; winners: Player[] | null };
export type PartyGame = Base & (
  | { kind: "imposter"; phase: "talk" | "vote" | "result"; card: { word: string } | { imposter: true } | null; voted: number; mine: string | null; caught?: boolean; word?: string; imposter?: Player }
  | { kind: "hotseat"; phase: "seat" | "result"; seat: Player; ask: { body: string; by: string } | null; mine: "real" | "cap" | null; real: number; cap: number; waiting: number }
  | { kind: "guess"; phase: "play" | "reveal" | "result"; names: string[]; file: string | null; mine: string | null; scores: (Player & { n: number })[]; answer?: string; got?: Player | null }
  | { kind: "aux"; phase: "pick" | "a" | "b" | "vote" | "result"; picked: [boolean, boolean]; file: string | null; song: string | null; mine: "a" | "b" | null; votes: [number, number] | null }
);
export type PartyState = { now: number; lead: boolean; game: PartyGame | null; hype: { level: number; burst: number | null } | null; streaks: Record<string, number> };
export type Board = { top: { id: string; username: string; avatar_url: string | null; wins: number; streak: number }[]; hot: { id: string; username: string; streak: number } | null; me: { streak: number; best: number; wins: number; week: number; chrome: boolean } | null };

export const GAME_INFO = {
  imposter: { name: "Imposter", note: "Everyone gets the word except one person. Find them", color: "#e5173f", text: "#ffffff" },
  hotseat: { name: "Hot seat", note: "60 seconds each. Chat sends the questions", color: "#ff8a3d", text: "#000000" },
  guess: { name: "Guess the song", note: "Five clips. First right answer takes the round", color: "#ff5fa2", text: "#000000" },
  aux: { name: "Aux battle", note: "Two people, one song each, the room picks", color: "#b79bff", text: "#000000" },
} as const;
export const secondsLeft = (ends: number, now: number) => Math.max(0, Math.ceil((ends - now) / 1000));
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
/** Said by whoever won, or that nobody did. */
export const wonBy = (winners: readonly Player[] | null) => (!winners?.length ? "Nobody won that one" : `${winners.map((w) => `@${w.username}`).join(", ").replace(/, ([^,]*)$/, " and $1")} won`);
