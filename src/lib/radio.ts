import { parseMusicLink } from "./music-links";

/** The radio bot: one shared song list for a live. Every phone plays the song itself, from the real site's own player, at the same spot. */
export type RadioSource = "youtube" | "soundcloud" | "spotify" | "library";
export type RadioLink = { source: Exclude<RadioSource, "library">; url: string; /** YouTube's own id for the video. */ videoId?: string };
export type RadioItem = { id: string; source: RadioSource; title: string; by: string; votes: number; /** When it was added, in milliseconds. */ at: number };
export type RadioClock = { /** When the song would have started if it had never been paused, in server milliseconds. */ startedAt: number; pausedAt: number | null };

const YOUTUBE = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const VIDEO = /^[\w-]{11}$/;

function youtubeId(text: string): string | null {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase(), parts = url.pathname.split("/").filter(Boolean);
  const id = host === "youtu.be" ? parts[0] : !YOUTUBE.has(host) ? null : parts[0] === "watch" ? url.searchParams.get("v") : ["shorts", "live", "embed"].includes(parts[0] ?? "") ? parts[1] : null;
  return id && VIDEO.test(id) ? id : null;
}

/** One song from YouTube, SoundCloud or Spotify. Anything else, playlists and artist pages included, is refused. */
export function parseRadioLink(input: string): RadioLink | null {
  const text = input.trim();
  if (!text || text.length > 300) return null;
  const videoId = youtubeId(text);
  if (videoId) return { source: "youtube", videoId, url: `https://www.youtube.com/watch?v=${videoId}` };
  const music = parseMusicLink(text);
  if (!music) return null;
  const url = new URL(music.url), parts = url.pathname.split("/").filter(Boolean);
  if (music.provider === "soundcloud") return url.hostname !== "on.soundcloud.com" && (parts.length !== 2 || ["sets", "tracks", "albums", "likes", "reposts"].includes(parts[1]!)) ? null : { source: "soundcloud", url: music.url };
  if (url.hostname === "open.spotify.com" && (parts[0]?.startsWith("intl-") ? parts[1] : parts[0]) !== "track") return null;
  return { source: "spotify", url: music.url };
}

/** Spotify doesn't let apps play one song to a room, so everybody starts those on their own. */
export const playsTogether = (source: RadioSource) => source !== "spotify";
/** Effects and crossfades need the sound itself, which only the app's own songs give us. */
export const canMix = (source: RadioSource) => source === "library";

/** Most votes first. A tie goes to whoever added theirs first. */
export const queueOrder = <T extends Pick<RadioItem, "votes" | "at" | "id">>(items: readonly T[]): T[] => [...items].sort((a, b) => b.votes - a.votes || a.at - b.at || (a.id < b.id ? -1 : 1));
export const canAdd = (items: readonly Pick<RadioItem, "by">[], userId: string, limit: number | null) => limit === null || items.filter((i) => i.by === userId).length < limit;
/** Half the room, and never fewer than one person. */
export const skipsNeeded = (watching: number) => Math.max(1, Math.ceil(watching / 2));

/** How far into the song everybody should be, in seconds. */
export const spotAt = (clock: RadioClock, now: number) => Math.max(0, ((clock.pausedAt ?? now) - clock.startedAt) / 1000);
export const pause = (clock: RadioClock, now: number): RadioClock => (clock.pausedAt === null ? { ...clock, pausedAt: now } : clock);
export const resume = (clock: RadioClock, now: number): RadioClock => (clock.pausedAt === null ? clock : { startedAt: clock.startedAt + (now - clock.pausedAt), pausedAt: null });
/** Small gaps are left alone, because jumping is easier to hear than being a moment behind. */
export const needsJump = (mine: number, theirs: number, slack = 1.5) => Math.abs(mine - theirs) > slack;

/** Equal power, so the middle of the slider is as loud as the ends. */
export function crossfade(slide: number): [a: number, b: number] {
  const at = Math.min(1, Math.max(0, slide)) * (Math.PI / 2);
  return [Math.cos(at), Math.sin(at)];
}

type Person = { id: string; username: string };
export type RadioSong = { id: string; source: RadioSource; /** YouTube's id, the song's address, or the file in the music library. */ ref: string; title: string | null; artist: string | null; cover: string | null; by: string | null; started_at: number; paused_at: number | null; skips: number; my_skip: boolean };
export type RadioWaiting = { id: string; source: RadioSource; title: string; artist: string; cover: string | null; by: string | null; mine: boolean; votes: number; voted: boolean };
export type RadioWho = "everyone" | "panel" | "dj";
/** What wc95_see() answers. */
export type RadioState = {
  on: boolean; now: number; /** Somebody who runs the app is playing this to every live. */ air: string | null; on_air: boolean;
  runs: boolean; lead: boolean; booth: boolean; can_add: boolean; aux: Person | null; dj: Person | null;
  who: RadioWho; limit: number | null; volume: number; duck: boolean; vote_skip: boolean; hidden: boolean; air_ok: boolean; light: string | null;
  song: RadioSong | null; queue: RadioWaiting[];
};
export const SOURCE_NAME: Record<RadioSource, string> = { youtube: "YouTube", soundcloud: "SoundCloud", spotify: "Spotify", library: "Wontchange" };
const SLEEVES = ["#3ddcff", "#ffd400", "#8dff6e", "#b79bff", "#ff8a3d"];
export const sleeveColor = (id: string) => SLEEVES[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % SLEEVES.length]!;
