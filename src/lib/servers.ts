import { parseMusicLink, type MusicLink } from "@/lib/music-links";

export type ServerPerson = { id: string; username: string; name: string; avatar_url: string | null };
export type ServerCard = { id: string; slug: string; name: string; about: string; color: string; joined: boolean; members: number; today: number; /** New messages since you last looked. */ fresh: boolean };
export type ServerAsk = { id: string; name: string; about: string; color: string; mine: boolean; by: string | null };
export type ServerList = { staff: boolean; servers: ServerCard[]; asked: ServerAsk[] };
/** A part of a server. They're all channels underneath, and `kind` says what goes in and how it's drawn. */
export type PartKind = "talk" | "photos" | "songs" | "polls" | "list" | "plans" | "news";
export type Channel = { id: string; name: string; kind: PartKind; /** You added it. */ mine?: boolean };
export type ServerMember = ServerPerson & { role: "member" | "mod" | "head"; rank: number; muted: boolean };
export type Server = {
  id: string; slug: string; name: string; about: string; rules: string; color: string; /** 5 owner, 4 staff, 3 runs it, 2 mod, 1 member, 0 nobody. */ rank: number;
  joined: boolean; muted_until: string | null; members: number; /** Members can add parts too. */ members_add?: boolean; can_add?: boolean; channels: Channel[]; people: ServerMember[]; banned: ServerPerson[] | null;
};
export type ServerMessage = {
  id: string; at: string; by: ServerPerson; body: string; photo: string | null; hearts: number; loved: boolean; mine: boolean; can_remove: boolean;
  reply: { username: string; body: string; photo_only: boolean } | null;
  /** A poll's answers. */ options?: PollOption[] | null; /** When a plan is happening. */ when?: string | null;
};
export type PollOption = { id: string; label: string; votes: number; mine: boolean };
export type ServerAct = "mute" | "unmute" | "kick" | "ban" | "unban" | "mod" | "unmod";

export const SERVER_COLORS = ["#ffd400", "#45d8ff", "#ff7ebd", "#8dff6e", "#ff8a4c", "#b9a0ff", "#ff4d5e", "#e8dcc4"];
export const channelName = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20);

/** The first song link in a message, and the words without it. Other links stay plain text on purpose. */
export function songIn(body: string): { link: MusicLink | null; words: string } {
  for (const word of body.split(/\s+/)) {
    const link = /^https?:\/\//i.test(word) ? parseMusicLink(word) : null;
    if (link) return { link, words: body.replace(word, "").trim() };
  }
  return { link: null, words: body };
}

/** Older pages and the newest one, put together without doubles. */
export function joinPages(older: ServerMessage[], newest: ServerMessage[]) {
  const fresh = new Set(newest.map((m) => m.id));
  return [...older.filter((m) => !fresh.has(m.id)), ...newest];
}
/** Somebody's messages in a row share one name and picture, for five minutes. */
export const carriesOn = (before: ServerMessage | undefined, m: ServerMessage) => !!before && !m.reply && before.by.id === m.by.id && Date.parse(m.at) - Date.parse(before.at) < 5 * 60_000;

/** Every kind somebody can add, in the words they see. */
export const PARTS: { kind: PartKind; name: string; about: string; start: string }[] = [
  { kind: "talk", name: "Chat", about: "Talk about one thing", start: "chat" },
  { kind: "photos", name: "Photo wall", about: "Photos side by side", start: "wall" },
  { kind: "songs", name: "Playlist", about: "Songs everybody adds to", start: "playlist" },
  { kind: "polls", name: "Polls", about: "Ask, and people vote", start: "polls" },
  { kind: "list", name: "Top list", about: "Vote things up and down the list", start: "top" },
  { kind: "plans", name: "Plans", about: "Meetups and who's going", start: "plans" },
  { kind: "news", name: "News", about: "Only mods post here", start: "news" },
];
/** Lists and plans have an order of their own, so there are no older pages to go back through. */
export const ownOrder = (kind: PartKind) => kind === "list" || kind === "plans";
export const byVotes = (all: ServerMessage[]) => [...all].sort((a, b) => b.hearts - a.hearts || a.at.localeCompare(b.at));
export const bySoonest = (all: ServerMessage[]) => [...all].sort((a, b) => Date.parse(a.when ?? a.at) - Date.parse(b.when ?? b.at));
/** Each answer's share, and whether you've voted. The shares only show once you have. */
export function pollShares(options: PollOption[]) {
  const total = options.reduce((n, o) => n + o.votes, 0);
  return { total, voted: options.some((o) => o.mine), shares: options.map((o) => (total ? Math.round((o.votes / total) * 100) : 0)) };
}
