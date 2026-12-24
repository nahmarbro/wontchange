import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import { parseMusicLink, resolveShortMusicLink } from "./music-links";
import { parseRadioLink, type RadioLink } from "./radio";
import { rpc } from "./realtime.server";

const ASK = { youtube: "https://www.youtube.com/oembed?format=json&url=", soundcloud: "https://soundcloud.com/oembed?format=json&url=", spotify: "https://open.spotify.com/oembed?url=" } as const;
const PICTURES = /^https:\/\/(i\.ytimg\.com|i\d*\.sndcdn\.com|i\.scdn\.co|image-cdn-[a-z]+\.spotifycdn\.com)\//;

/** Asks the site itself what the song is called. Songs that can't be played outside their own site are turned down here. */
async function lookUp(link: RadioLink) {
  const r = await fetch(ASK[link.source] + encodeURIComponent(link.url), { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!r?.ok) throw new Error(r && [401, 403].includes(r.status) ? "That one can't be played outside its own site. Try another version." : "Couldn't find that song. Check the link.");
  const got = (await r.json().catch(() => null)) as { title?: unknown; author_name?: unknown; thumbnail_url?: unknown } | null;
  const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 200) : "");
  const cover = text(got?.thumbnail_url), title = text(got?.title);
  if (!title) throw new Error("Couldn't find that song. Check the link.");
  return { title, artist: text(got?.author_name), cover: PICTURES.test(cover) ? cover : null };
}

export const addRadioSong = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ liveId: z.string().uuid(), song: z.union([z.object({ link: z.string().trim().min(1).max(300) }), z.object({ trackId: z.string().uuid() })]) }).parse(d))
  .handler(async ({ data, context }) => {
    const add = (source: string, ref: string, title: string, artist: string, cover: string | null) =>
      rpc<string>("wc95_add", { p_user: context.userId, p_live: data.liveId, p_source: source, p_ref: ref, p_title: title, p_artist: artist, p_cover: cover }, "Couldn't add that song. Try again.");
    // The database reads the song's own title. It was checked when it went into the library.
    if ("trackId" in data.song) { await add("library", data.song.trackId, "Song", "", null); return { ok: true as const }; }
    // Cheap check first, so nobody can use this to look things up from outside the live.
    if (!(await rpc<boolean>("wc95_may_add", { p_user: context.userId, p_live: data.liveId }))) throw new Error("You can't add songs right now.");
    const short = parseMusicLink(data.song.link), link = parseRadioLink(short ? (await resolveShortMusicLink(short)).url : data.song.link);
    if (!link || /^https:\/\/(on\.soundcloud\.com|spotify\.link)\//.test(link.url)) throw new Error("Paste a link to one song from YouTube, SoundCloud or Spotify.");
    const found = await lookUp(link);
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(`[SONG TITLE] ${[found.title, found.artist].filter(Boolean).join(" by ")}`);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    await add(link.source, link.videoId ?? link.url, found.title, found.artist, found.cover);
    return { ok: true as const };
  });
