import type { SupabaseClient } from "@supabase/supabase-js";
import { cloudflare, cut, inSession, keys, NOT_READY, rpc, TROUBLE } from "./realtime.server";

/**
 * Sharing a phone's whole screen in a live. The iPhone app has a small second app that films the screen and sends it on a connection of its own.
 * It isn't signed in, so it shows a signed ticket instead. While it runs, its picture stands in for the camera in that person's list of tracks,
 * which is all everybody else needs to switch over.
 */
export type SentTrack = { mid: string; name: string; kind: string; /** Only on a shared phone screen: where to get it. */ session?: string; /** Their camera, to go back to. */ was?: { mid: string; name: string } };
type Pass = { v: "ticket" | "run" | "voice"; /** The page's own connection, so an old copy of the live can tell it was replaced. */ main?: string; live: string; user: string; until: number; session?: string; mid?: string; name?: string; /** The phone's own sound, from newer versions of the app. */ sound?: { mid: string; name: string } };
type Share = { session: string; name: string; sound?: { mid: string; name: string } };

const TICKET_MS = 10 * 60_000, RUN_MS = 6 * 3_600_000, QUIET_MS = 6000;
const text = new TextEncoder();
const pack = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unpack = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function key() {
  const found = await keys();
  if (!found) throw new Error(NOT_READY);
  // Its own purpose in front, so nothing signed here means anything anywhere else.
  return crypto.subtle.importKey("raw", text.encode(`phone-share:${found.secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function sign(pass: Pass) {
  const body = pack(text.encode(JSON.stringify(pass)));
  return `${body}.${pack(new Uint8Array(await crypto.subtle.sign("HMAC", await key(), text.encode(body))))}`;
}
async function read(pass: unknown, v: Pass["v"]): Promise<Pass | null> {
  if (typeof pass !== "string" || pass.length > 2000) return null;
  const [body, mark] = pass.split(".");
  if (!body || !mark) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await key(), unpack(mark), text.encode(body)))) return null;
    const found = JSON.parse(new TextDecoder().decode(unpack(body))) as Pass;
    return found.v === v && found.until > Date.now() ? found : null;
  } catch { return null; }
}
export const voicePass = (user: string, live: string, session: string, main: string) => sign({ v: "voice", live, user, session, main, until: Date.now() + RUN_MS });
/** The app's sound outlives the page's connection, so it goes by its own. */
export const stillTheirs = (pass: { session?: string; main?: string }, mine: { session: string; sound?: string | null }) => (mine.sound ? mine.sound === pass.session : pass.main === mine.session);
export const readVoicePass = (pass: unknown) => read(pass, "voice");
export const ticketFor = (user: string, live: string) => sign({ v: "ticket", live, user, until: Date.now() + TICKET_MS });

/** Puts the shared screen where the camera was, and its sound on a line of its own. Null when there's no picture to stand in for yet. */
export function withShare(sent: SentTrack[], share: Share): SentTrack[] | null {
  const at = sent.findIndex((t) => t.kind === "video");
  if (at < 0) return null;
  const now = sent[at]!, was = now.was ?? { mid: now.mid, name: now.name };
  const tracks: SentTrack[] = sent.map((t, i) => (i === at ? { mid: was.mid, name: share.name, kind: "video", session: share.session, was } : t)).filter((t) => t.kind !== "screen");
  return share.sound ? [...tracks, { ...share.sound, kind: "screen", session: share.session }] : tracks;
}
/** Puts their camera back and takes the screen's sound away, unless something newer is there. */
export const withoutShare = (sent: SentTrack[], session: string): SentTrack[] => sent.filter((t) => t.session !== session || t.was).map((t) => (t.session === session && t.was ? { ...t.was, kind: "video" } : t));

const people = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
type Row = { session_id: string | null; sent: SentTrack[]; share_off: boolean; screen: boolean; beat_at: string; live: { allow_share: boolean; host_id: string } };
async function standing(user: string, live: string): Promise<{ row: Row; stop: null } | { row: Row | null; stop: string }> {
  const db = await people();
  const [mine, found] = await Promise.all([
    // The same check the camera goes through: the live is on, they're up on the panel, and nobody paused them.
    rpc<{ session: string; voice: boolean } | null>("wc70_session", { p_user: user, p_live: live, p_send: true }),
    db.from("wc70_people").select("session_id,sent,share_off,screen,beat_at,live:wc70_lives!inner(allow_share,host_id)").eq("live_id", live).eq("user_id", user).maybeSingle(),
  ]);
  if (found.error) throw new Error(TROUBLE);
  const row = found.data as unknown as Row | null;
  if (!mine || !row) return { row, stop: "You're not up in the live anymore, so your screen stopped." };
  if (mine.voice) return { row, stop: "This live is voice only." };
  if (row.share_off || (!row.live.allow_share && row.live.host_id !== user)) return { row, stop: "The host stopped your screen share." };
  return { row, stop: null };
}
/** The database hands things back in its own order, so compare what matters. */
const names = (tracks: SentTrack[]) => tracks.map((t) => `${t.kind} ${t.name} ${t.mid} ${t.was?.name ?? ""}`).sort().join();
const save = (user: string, live: string, row: Row, tracks: SentTrack[]) =>
  names(tracks) === names(row.sent) ? Promise.resolve(true) : rpc<boolean>("wc70_sent", { p_user: user, p_live: live, p_session: row.session_id, p_tracks: tracks });

async function start(body: Record<string, unknown>) {
  const pass = await read(body.ticket, "ticket");
  if (!pass) return { stop: "Open the live in Wontchange and tap Share your screen first." };
  const { sdp, mid, sound: soundMid } = body, okMid = (m: unknown): m is string => typeof m === "string" && /^[\w-]{1,32}$/.test(m);
  if (typeof sdp !== "string" || sdp.length < 20 || sdp.length > 200_000 || !okMid(mid) || (soundMid !== undefined && (!okMid(soundMid) || soundMid === mid))) return { stop: TROUBLE };
  const { row, stop } = await standing(pass.user, pass.live);
  if (stop !== null) return { stop };
  const { sessionId } = await cloudflare("POST", "sessions/new");
  if (!sessionId) return { stop: TROUBLE };
  const name = `phone-${crypto.randomUUID()}`, sound = okMid(soundMid) ? { mid: soundMid, name: `phone-sound-${crypto.randomUUID()}` } : undefined;
  const reply = await cloudflare("POST", inSession(sessionId, "tracks/new"), { sessionDescription: { type: "offer", sdp }, tracks: [{ location: "local", mid, trackName: name }, ...(sound ? [{ location: "local", mid: sound.mid, trackName: sound.name }] : [])] });
  const before = row.sent.find((t) => t.session && t.kind === "video");
  const tracks = withShare(row.sent, { session: sessionId, name, sound });
  if (!reply.sessionDescription || !tracks || !(await save(pass.user, pass.live, row, tracks))) {
    await cut(sessionId, sound ? [mid, sound.mid] : [mid]);
    return { stop: "Your live is still connecting. Wait a few seconds and try again." };
  }
  await (await people()).from("wc70_people").update({ screen: true, share_at: new Date().toISOString() }).eq("live_id", pass.live).eq("user_id", pass.user);
  // An older share that never said goodbye.
  if (before?.session) await cut(before.session, ["0", ...row.sent.filter((t) => t.session === before.session && t.kind === "screen").map((t) => t.mid)]);
  return { sdp: reply.sessionDescription.sdp, token: await sign({ v: "run", live: pass.live, user: pass.user, until: Date.now() + RUN_MS, session: sessionId, mid, name, sound }) };
}

const lines = (pass: Pass) => [pass.mid!, ...(pass.sound ? [pass.sound.mid] : [])];
async function end(pass: Pass, row: Row | null) {
  await cut(pass.session, lines(pass));
  if (row?.sent.some((t) => t.session === pass.session)) {
    // First, or the database would put the screen straight back (wc70_sent keeps one that's still going).
    await (await people()).from("wc70_people").update({ screen: false, share_at: null }).eq("live_id", pass.live).eq("user_id", pass.user);
    await save(pass.user, pass.live, row, withoutShare(row.sent, pass.session!));
  }
}

/** Every few seconds while a screen is going out. */
async function keepOn(body: Record<string, unknown>) {
  const pass = await read(body.token, "run");
  if (!pass) return { stop: "Your screen share ended. Start it again from the live." };
  const { row, stop } = await standing(pass.user, pass.live);
  if (stop !== null) { await end(pass, row); return { stop }; }
  if (row.sent.some((t) => t.session && t.kind === "video" && t.session !== pass.session)) { await cut(pass.session, lines(pass)); return { stop: "You started sharing somewhere else." }; }
  // Their camera reconnected and replaced the list, so the screen goes back in. With nothing there yet, the next turn does it.
  const tracks = withShare(row.sent, { session: pass.session!, name: pass.name!, sound: pass.sound });
  if (tracks) await save(pass.user, pass.live, row, tracks);
  // The phone may put the app itself to sleep while they're in another one. Their screen is still going, so they're still here.
  const asleep = Date.now() - Date.parse(row.beat_at) > QUIET_MS;
  await (await people()).from("wc70_people").update({ screen: true, share_at: new Date().toISOString(), ...(asleep ? { beat_at: new Date().toISOString() } : {}) }).eq("live_id", pass.live).eq("user_id", pass.user).eq("role", "stage");
  return { ok: true };
}

async function off(body: Record<string, unknown>) {
  const pass = await read(body.token, "run");
  if (pass) await end(pass, (await standing(pass.user, pass.live)).row);
  return { ok: true };
}

export const PHONE_SHARE_PATH = "/api/phone-share";
export async function handlePhoneShare(request: Request): Promise<Response> {
  const say = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  if (request.method !== "POST") return say({ stop: "Not allowed" }, 405);
  try {
    const raw = await request.text();
    if (raw.length > 220_000) return say({ stop: TROUBLE }, 413);
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (body.act === "start") return say(await start(body));
    if (body.act === "on") return say(await keepOn(body));
    if (body.act === "off") return say(await off(body));
    return say({ stop: "Update Wontchange to share your screen." }, 400);
  } catch (e) {
    console.error("[WONTCHANGE] phone share", e instanceof Error ? e.message : "failed");
    // Not a "stop": one bad moment on the network shouldn't end a share that's running.
    return say({ error: TROUBLE }, 500);
  }
}

/** The iPhone app plays a live's sound while its page sleeps in the background, so it says they're still here. */
export async function handleLiveVoice(request: Request): Promise<Response> {
  const say = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  if (request.method !== "POST") return say({ stop: "Not allowed" }, 405);
  try {
    const raw = await request.text();
    if (raw.length > 4000) return say({ stop: TROUBLE }, 413);
    const pass = await readVoicePass((JSON.parse(raw) as Record<string, unknown>).pass);
    if (!pass) return say({ stop: "Join the live again." });
    const mine = await rpc<{ session: string; sound?: string | null } | null>("wc70_session", { p_user: pass.user, p_live: pass.live, p_send: false });
    if (!mine || !stillTheirs(pass, mine)) return say({ stop: "This live is over." });
    await (await people()).from("wc70_people").update({ beat_at: new Date().toISOString() }).eq("live_id", pass.live).eq("user_id", pass.user).in("role", ["stage", "watching"]);
    return say({ ok: true });
  } catch (e) {
    console.error("[WONTCHANGE] live voice", e instanceof Error ? e.message : "failed");
    return say({ error: TROUBLE }, 500);
  }
}
