import { parseMusicLink, type MusicLink } from "@/lib/music-links";

export type ServerPerson = { id: string; username: string; name: string; avatar_url: string | null };
export type ServerCard = { id: string; slug: string; name: string; about: string; color: string; joined: boolean; members: number; today: number; /** New messages since you last looked. */ fresh: boolean };
export type ServerAsk = { id: string; name: string; about: string; color: string; mine: boolean; by: string | null };
export type ServerList = { staff: boolean; servers: ServerCard[]; asked: ServerAsk[] };
export type Channel = { id: string; name: string; kind: "talk" | "photos" };
export type ServerMember = ServerPerson & { role: "member" | "mod" | "head"; rank: number; muted: boolean };
export type Server = {
  id: string; slug: string; name: string; about: string; rules: string; color: string; /** 5 owner, 4 staff, 3 runs it, 2 mod, 1 member, 0 nobody. */ rank: number;
  joined: boolean; muted_until: string | null; members: number; channels: Channel[]; people: ServerMember[]; banned: ServerPerson[] | null;
};
export type ServerMessage = {
  id: string; at: string; by: ServerPerson; body: string; photo: string | null; hearts: number; loved: boolean; mine: boolean; can_remove: boolean;
  reply: { username: string; body: string; photo_only: boolean } | null;
};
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
