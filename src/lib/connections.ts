export const SERVICES = ["spotify", "soundcloud", "instagram"] as const;
export type Service = (typeof SERVICES)[number];
export type Audience = "friends" | "everyone";
export type Connection = { service: Service; handle: string; audience: Audience };
export const SERVICE_INFO: Record<Service, { name: string; color: string; hint: string }> = {
  spotify: { name: "Spotify", color: "#1ed760", hint: "Paste your profile link. In Spotify, open your profile, then tap Share." },
  soundcloud: { name: "SoundCloud", color: "#ff7733", hint: "Your profile link, or the name at the end of it" },
  instagram: { name: "Instagram", color: "#ff5fa2", hint: "Your username or profile link" },
};

const HOSTS: Record<Service, RegExp> = { spotify: /^open\.spotify\.com$/, soundcloud: /^((www|m)\.)?soundcloud\.com$/, instagram: /^((www|m)\.)?instagram\.com$/ };
// Pages on those sites that aren't people.
const PAGES = new Set(["p", "reel", "reels", "explore", "stories", "accounts", "direct", "tv", "discover", "stream", "you", "upload", "search", "charts", "pages", "settings", "messages", "notifications"]);
const HANDLE = { soundcloud: /^[a-z0-9_-]{1,60}$/, instagram: /^(?!.*\.\.)[a-z0-9_][a-z0-9_.]{0,29}$/ };

/** Turns what somebody typed or pasted into the part worth keeping, or null. Only a person's page on the real site gets through. */
export function parseHandle(service: Service, input: string): string | null {
  const text = input.trim();
  if (!text || text.length > 300) return null;
  let parts: string[];
  if (text.includes("/")) {
    let url: URL;
    try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
    if (!HOSTS[service].test(url.hostname) || url.username || url.password || url.port) return null;
    parts = url.pathname.split("/").filter(Boolean);
  } else parts = service === "spotify" ? ["user", text] : [text.replace(/^@/, "")];
  if (service === "spotify") {
    if (parts[0]?.startsWith("intl-")) parts.shift();
    const [kind, id] = parts;
    return parts.length === 2 && ((kind === "user" && /^[A-Za-z0-9_.%-]{1,60}$/.test(id!)) || (kind === "artist" && /^[A-Za-z0-9]{22}$/.test(id!))) ? `${kind}/${id}` : null;
  }
  const name = parts[0]?.toLowerCase() ?? "";
  return parts.length === 1 && HANDLE[service].test(name) && !PAGES.has(name) ? name : null;
}
export const connectionUrl = (c: Pick<Connection, "service" | "handle">) => ({ spotify: "https://open.spotify.com/", soundcloud: "https://soundcloud.com/", instagram: "https://www.instagram.com/" })[c.service] + c.handle;
/** Spotify's own ids mean nothing to people, so only the other two show a name. */
export const connectionLabel = (c: Pick<Connection, "service" | "handle">) => (c.service === "spotify" ? "Spotify" : `@${c.handle}`);
