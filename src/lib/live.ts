export type LivePerson = { id: string; user_id: string; username: string; avatar_url: string | null; muted: boolean; quiet: boolean; cam_off: boolean; screen: boolean; share_muted: boolean; share_off: boolean; kinds: ("audio" | "video")[]; key: string | null; /** Which of each kind they send now. */ parts?: Partial<Record<"audio" | "video" | "screen", string>> | null };
export type LiveVote = { id: string; kind: "poll" | "fit"; question: string; options: string[]; by: string; username: string; open: boolean; seconds: number; mine: number | null; counts: number[] };
export type LiveInvite = { user_id: string; username: string; avatar_url: string | null; by: string };
export type LiveFound = { id: string; username: string; avatar_url: string | null; invited: boolean };
export type LiveExtras = { slow: number; /** Which of your own open copies has this live. */ copy?: string | null; /** Who invited you up on the panel. */ up?: string | null; /** You closed the app while you were up. */ back?: boolean | null; invites?: LiveInvite[] | null; pinned: { id: string; username: string; body: string } | null; vote: LiveVote | null; /** Whether the soundboard is allowed. Missing means yes. */ sounds?: boolean; /** Movie night: curtains open when you join. */ movie?: boolean; /** The app's owner, while they're in somebody else's live. */ boss?: string | null; /** Everybody who runs the app and is in somebody else's live. */ bosses?: { id: string; username: string }[] | null; /** Glow colors by user id. */ glow?: Record<string, string> | null };
export type LiveState = {
  title: string; is_public: boolean; voice: boolean; started_at: string; hearts: number; check: boolean; watching: number;
  allow: { ask: boolean; chat: boolean; share: boolean };
  extras: LiveExtras;
  me: { role: "watching" | "asking" | "stage" | "removed"; muted: boolean; host: boolean; staff: boolean; helper?: boolean; /** The app's owner: runs any live they're in. */ owner?: boolean; can_talk: boolean };
  host: { id: string; username: string; avatar_url: string | null };
  stage: LivePerson[];
  /** Host only. */
  asking: { user_id: string; username: string; avatar_url: string | null }[] | null;
  people: { user_id: string; username: string; helper?: boolean }[] | null;
  chat: { id: string; user_id: string; username: string; avatar_url: string | null; body: string }[];
};
export type LiveBeat = LiveState | { over: string; /** Another of your own open copies has it now. */ moved?: boolean };
export type LiveListing = { id: string; title: string; is_public: boolean; voice: boolean; mine: boolean; username: string; avatar_url: string | null; reports: number; watching: number; pinned?: boolean; movie?: boolean };
export type LiveList = { can_public: boolean; on: boolean; /** Only the owner can pin, and only their own live. */ can_pin?: boolean; lives: LiveListing[] };
export type LiveStaffState = { admin: boolean; lives_on: boolean; public_on: boolean; month_gb: number; used_gb: number; checks_left: number; adults: { id: string; username: string }[] };

/** Host included. The database has the same number in wc70_answer() and wc72_step_up(). */
export const PANEL = 19;

export const REPORT_REASONS = ["Someone looks under 18 and unsafe", "Nudity or sexual content", "Bullying or threats", "Drugs, weapons or danger", "Something else"] as const;
