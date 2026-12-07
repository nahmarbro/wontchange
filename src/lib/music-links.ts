// SoundCloud and Spotify song links. Only these sites are accepted, and people always open the song on the real site.
export type MusicLink = { provider: "soundcloud" | "spotify"; url: string };

const SOUNDCLOUD_HOSTS = new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com", "on.soundcloud.com"]);
const SPOTIFY_HOSTS = new Set(["open.spotify.com", "spotify.link"]);

export function parseMusicLink(input: string): MusicLink | null {
  const text = input.trim();
  if (!text || text.length > 300) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, "");
  if (SOUNDCLOUD_HOSTS.has(host)) {
    // soundcloud.com/artist/song, or a short on.soundcloud.com/code link.
    const parts = path.split("/").filter(Boolean);
    if (!parts.length || (host !== "on.soundcloud.com" && parts.length < 2)) return null;
    return { provider: "soundcloud", url: `https://${host}${path}` };
  }
  if (SPOTIFY_HOSTS.has(host)) {
    const parts = path.split("/").filter(Boolean);
    if (host === "open.spotify.com") {
      const kind = parts[0]?.startsWith("intl-") ? parts[1] : parts[0];
      if (!kind || !["track", "album", "playlist", "artist", "episode", "show"].includes(kind)) return null;
    } else if (!parts.length) return null;
    return { provider: "spotify", url: `https://${host}${path}` };
  }
  return null;
}

export const MUSIC_LINK_LABEL: Record<MusicLink["provider"], string> = { soundcloud: "SoundCloud", spotify: "Spotify" };

/** The official player address for a link, or null when it can't be played inside the app (short links, artist pages). */
export function musicEmbed(link: MusicLink, autoplay = false): { src: string; height: number } | null {
  const parsed = parseMusicLink(link.url);
  if (!parsed) return null;
  const url = new URL(parsed.url);
  if (parsed.provider === "soundcloud") {
    if (url.hostname === "on.soundcloud.com") return null;
    const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(parsed.url)}&auto_play=${autoplay}&visual=false&show_comments=false&show_teaser=false`;
    return { src, height: 166 };
  }
  if (url.hostname !== "open.spotify.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0]?.startsWith("intl-")) parts.shift();
  const [kind, id] = parts;
  if (!id || !/^[A-Za-z0-9]+$/.test(id) || !["track", "album", "playlist", "episode", "show"].includes(kind)) return null;
  return { src: `https://open.spotify.com/embed/${kind}/${id}`, height: kind === "track" || kind === "episode" ? 152 : 352 };
}

const SHORT_HOSTS = new Set(["on.soundcloud.com", "spotify.link"]);

/** Short share links are turned into the full song address once, when the post is saved, so they can play inside the app. */
export async function resolveShortMusicLink(link: MusicLink, fetcher: typeof fetch = fetch): Promise<MusicLink> {
  let current = link;
  for (let hop = 0; hop < 4 && SHORT_HOSTS.has(new URL(current.url).hostname); hop++) {
    try {
      const res = await fetcher(current.url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(4000) });
      const location = res.headers.get("location");
      const next = location ? parseMusicLink(new URL(location, current.url).toString()) : null;
      if (!next || next.provider !== link.provider) return link;
      current = next;
    } catch {
      return link;
    }
  }
  return SHORT_HOSTS.has(new URL(current.url).hostname) ? link : current;
}
