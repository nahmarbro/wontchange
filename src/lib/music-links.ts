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
