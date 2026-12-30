import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { FIT_OPTIONS, GAMES } from "./live-games";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cloudflare, cut, elsewhere, inSession, keys, NOT_READY, rpc, TROUBLE } from "./realtime.server";

const liveInput = z.object({ liveId: z.string().uuid() });
const sdp = z.string().min(20).max(200_000);
const kind = z.enum(["audio", "video", "screen"]);
const mid = z.string().regex(/^[\w-]{1,32}$/);
type Kind = z.infer<typeof kind>;
type Track = { mid: string; name: string; kind: Kind; /** A phone's screen comes from a connection of its own (phone-share.server.ts). */ session?: string };

async function cutEveryone(liveId: string) {
  const all = await rpc<{ session: string; mids: string[] }[]>("wc70_cutoff", { p_live: liveId });
  await Promise.all(all.map((x) => cut(x.session, x.mids)));
}
async function mySession(userId: string, liveId: string, sending: boolean) {
  const mine = await rpc<{ session: string; voice: boolean; /** The iPhone app's own sound, while it's up. */ sound?: string | null } | null>("wc70_session", { p_user: userId, p_live: liveId, p_send: sending });
  if (!mine) throw new Error(sending ? "You're not on camera." : "This live is over.");
  return mine;
}

/** The iPhone app's sound has a connection of its own. Its pass says which, and only works for the person and live it was made for. */
const pass = z.string().min(10).max(2000).optional();
async function soundSession(userId: string, liveId: string, given: string | undefined, mine: { session: string; sound?: string | null }) {
  const { readVoicePass, stillTheirs } = await import("./phone-share.server");
  const found = await readVoicePass(given);
  if (!found?.session || found.user !== userId || found.live !== liveId || !stillTheirs(found, mine)) throw new Error(TROUBLE);
  return found.session;
}

/** Having keys isn't enough: a mistyped one looks fine until somebody goes live. Asks Cloudflare once and remembers the answer. */
let known: { ready: boolean; status: "ok" | "missing" | "refused"; until: number } | null = null;
export const liveReady = createServerFn({ method: "GET" }).handler(async () => {
  if (!known || known.until < Date.now()) {
    if (!(await keys())) known = { ready: false, status: "missing", until: Date.now() + 15_000 };
    else {
      const ok = await cloudflare("POST", "sessions/new").then((r) => !!r.sessionId, () => false);
      known = { ready: ok, status: ok ? "ok" : "refused", until: Date.now() + (ok ? 3_600_000 : 60_000) };
    }
  }
  return { ready: known.ready, status: known.status };
});

export const startLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ title: z.string().trim().min(1).max(60), isPublic: z.boolean(), voice: z.boolean(), agreed: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await keys())) throw new Error(NOT_READY);
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.title);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    return { id: await rpc<string>("wc70_start", { p_user: context.userId, p_title: data.title, p_public: data.isPublic, p_voice: data.voice }, "Couldn't start your live. Try again.") };
  });

export const openLiveSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ pass }).parse(d))
  .handler(async ({ data, context }) => {
    // Ask the database first, so nobody can open sessions on lives they can't watch.
    if (!(await rpc<boolean>("wc70_can_watch", { p_user: context.userId, p_live: data.liveId }))) throw new Error("This live is over.");
    // The app's sound can still be going while only the page lost its connection. Then it stays.
    const sound = data.pass ? await (await import("./phone-share.server")).readVoicePass(data.pass) : null;
    const { sessionId } = await cloudflare("POST", "sessions/new");
    if (!sessionId) throw new Error(TROUBLE);
    const kept = await rpc<boolean>("wc108_session", { p_user: context.userId, p_live: data.liveId, p_session: sessionId, p_sound: sound?.user === context.userId && sound.live === data.liveId ? sound.session ?? null : null });
    return { ok: true as const, kept: !!kept };
  });

export const sendLiveTracks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ sdp, tracks: z.array(z.object({ mid, kind })).min(1).max(3) }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, true);
    if (mine.voice && (data.tracks.some((t) => t.kind !== "audio") || /^m=video [1-9]/m.test(data.sdp))) throw new Error("This live is voice only.");
    const tracks: Track[] = data.tracks.map((t) => ({ ...t, name: `${t.kind}-${crypto.randomUUID()}` }));
    const reply = await cloudflare("POST", inSession(mine.session, "tracks/new"), {
      sessionDescription: { type: "offer", sdp: data.sdp },
      tracks: tracks.map((t) => ({ location: "local", mid: t.mid, trackName: t.name })),
    });
    if (!reply.sessionDescription) throw new Error(TROUBLE);
    // Taken off camera while connecting? Then nothing of theirs goes out.
    if (!(await rpc<boolean>("wc70_sent", { p_user: context.userId, p_live: data.liveId, p_session: mine.session, p_tracks: tracks }))) {
      await cut(mine.session, tracks.map((t) => t.mid));
      throw new Error("You're not on camera.");
    }
    return { sdp: reply.sessionDescription.sdp };
  });

export const openLiveVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    if (!mine.session) throw new Error(TROUBLE);
    const { sessionId } = await cloudflare("POST", "sessions/new");
    if (!sessionId) throw new Error(TROUBLE);
    // From here on this is the one that counts, and any older one is turned away.
    await rpc("wc108_sound", { p_user: context.userId, p_live: data.liveId, p_session: mine.session, p_sound: sessionId });
    const { voicePass } = await import("./phone-share.server");
    return { pass: await voicePass(context.userId, data.liveId, sessionId, mine.session) };
  });

export const sendLiveVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ sdp, mid, pass }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, true), session = await soundSession(context.userId, data.liveId, data.pass, mine);
    if (/^m=video [1-9]/m.test(data.sdp)) throw new Error(TROUBLE);
    const name = `audio-${crypto.randomUUID()}`;
    const reply = await cloudflare("POST", inSession(session, "tracks/new"), { sessionDescription: { type: "offer", sdp: data.sdp }, tracks: [{ location: "local", mid: data.mid, trackName: name }] });
    if (!reply.sessionDescription) throw new Error(TROUBLE);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const row = await (supabaseAdmin as unknown as SupabaseClient).from("wc70_people").select("sent").eq("live_id", data.liveId).eq("user_id", context.userId).maybeSingle();
    const others = ((row.data as { sent: Track[] } | null)?.sent ?? []).filter((t) => t.kind !== "audio");
    const tracks: Track[] = [{ mid: elsewhere(session, data.mid), name, kind: "audio", session }, ...others];
    if (row.error || !(await rpc<boolean>("wc70_sent", { p_user: context.userId, p_live: data.liveId, p_session: mine.session, p_tracks: tracks }))) {
      await cut(session, [data.mid]);
      throw new Error("You're not on camera.");
    }
    return { sdp: reply.sessionDescription.sdp };
  });

/** With a pass, only the sound comes, on the app's own connection. `picture` leaves the sound out for the page. */
export const receiveLiveTracks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ personId: z.string().uuid(), pass, picture: z.boolean().optional(), kinds: z.array(kind).min(1).max(3).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    const source = await rpc<{ session: string; tracks: Track[] } | null>("wc70_source", { p_user: context.userId, p_live: data.liveId, p_person: data.personId });
    if (!source) throw new Error("They're not on camera.");
    const to = data.pass ? await soundSession(context.userId, data.liveId, data.pass, mine) : mine.session;
    const wanted = source.tracks.filter((t) => (data.pass ? t.kind !== "video" : (!data.picture || t.kind === "video") && (!data.kinds || data.kinds.includes(t.kind))));
    if (!wanted.length) return { sdp: null, tracks: [] };
    const reply = await cloudflare("POST", inSession(to, "tracks/new"), { tracks: wanted.map((t) => ({ location: "remote", sessionId: t.session ?? source.session, trackName: t.name })) });
    const got = (reply.tracks ?? []).flatMap((t) => { const from = source.tracks.find((s) => s.name === t.trackName); return t.mid && from ? [{ mid: t.mid, kind: from.kind, ...(data.kinds ? { part: from.name.slice(-12) } : {}) }] : []; });
    await rpc("wc70_got", { p_user: context.userId, p_live: data.liveId, p_session: mine.session, p_mids: got.map((g) => (data.pass ? elsewhere(to, g.mid) : g.mid)) });
    return { sdp: reply.sessionDescription?.sdp ?? null, tracks: got };
  });

export const finishReceiving = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ sdp, pass }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    await cloudflare("PUT", inSession(data.pass ? await soundSession(context.userId, data.liveId, data.pass, mine) : mine.session, "renegotiate"), { sessionDescription: { type: "answer", sdp: data.sdp } });
    return { ok: true as const };
  });

export const stopReceiving = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ mids: z.array(mid).min(1).max(8), pass }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    await cut(data.pass ? await soundSession(context.userId, data.liveId, data.pass, mine) : mine.session, data.mids);
    return { ok: true as const };
  });

/** Lets the iPhone app's screen recorder into this live, as you, for the next ten minutes. */
export const phoneShareTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, true);
    if (mine.voice) throw new Error("This live is voice only.");
    const { ticketFor } = await import("./phone-share.server");
    return { ticket: await ticketFor(context.userId, data.liveId) };
  });

/** Step off camera yourself, take someone off, or remove them from the live for good. */
export const takeOffLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ userId: z.string().uuid().optional(), remove: z.boolean().default(false) }).parse(d))
  .handler(async ({ data, context }) => {
    const off = await rpc<{ session: string | null; mids: string[] } | null>("wc70_take_off", { p_user: context.userId, p_live: data.liveId, p_target: data.userId ?? context.userId, p_remove: data.remove });
    if (off) await cut(off.session, off.mids);
    return { ok: true as const };
  });

export const endLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.parse(d))
  .handler(async ({ data, context }) => {
    await rpc("wc70_end", { p_user: context.userId, p_live: data.liveId }, "Couldn't end this live. Try again.");
    await cutEveryone(data.liveId);
    return { ok: true as const };
  });

export const sayInLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ body: z.string().trim().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    // Cheap check first: no safety review for somebody who can't chat here anyway.
    if (!(await rpc<boolean>("wc70_can_talk", { p_user: context.userId, p_live: data.liveId }))) throw new Error("You can't chat in this one.");
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate(data.body);
    if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    await rpc("wc70_say", { p_user: context.userId, p_live: data.liveId, p_body: data.body }, "Couldn't send that. Try again.");
    return { ok: true as const };
  });

const answer = z.string().trim().min(1).max(40);
export const startVote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ ask: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("fit") }),
    z.object({ kind: z.literal("game"), game: z.enum(["this-or-that", "would-you-rather"]), n: z.number().int().min(0) }),
    z.object({ kind: z.literal("poll"), question: z.string().trim().min(1).max(100), options: z.array(answer).min(2).max(4) }),
  ]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { ask } = data;
    let question = "Rate the fit", options: string[] = [...FIT_OPTIONS];
    if (ask.kind === "game") {
      // Ready-made questions come from the app's own list, so there's nothing to check.
      const picked = GAMES[ask.game][ask.n % GAMES[ask.game].length]!;
      question = picked[0]; options = [picked[1], picked[2]];
    } else if (ask.kind === "poll") {
      if (!(await rpc<boolean>("wc70_can_talk", { p_user: context.userId, p_live: data.liveId }))) throw new Error("This live is over.");
      question = ask.question; options = ask.options;
      const { moderate } = await import("./moderation.server");
      const verdict = await moderate([question, ...options].join("\n"));
      if (!verdict.allowed || verdict.needsReview) throw new Error(blockedMessage(verdict));
    }
    await rpc("wc71_start_vote", { p_user: context.userId, p_live: data.liveId, p_kind: ask.kind === "fit" ? "fit" : "poll", p_question: question, p_options: options }, "Couldn't start that. Try again.");
    return { ok: true as const };
  });

export const reportLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ reason: z.string().trim().min(1).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    const stopped = await rpc<boolean>("wc70_report", { p_user: context.userId, p_live: data.liveId, p_reason: data.reason }, "Couldn't send the report. Try again.");
    if (stopped) await cutEveryone(data.liveId);
    return { stopped };
  });

const PICTURE = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/;
/** A picture of everyone on camera in a public live. If it breaks the rules, the live stops right away. */
export const checkLivePicture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ picture: z.string().max(250_000).regex(PICTURE) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await rpc<boolean>("wc70_check_start", { p_user: context.userId, p_live: data.liveId }))) return { ok: true as const };
    const { moderate } = await import("./moderation.server");
    const verdict = await moderate("A picture from a public live video. It may show many people side by side, in a grid. Check every one of them.", [{ kind: "image", url: data.picture }], { requireMediaReview: true, workersImageReview: true });
    // Couldn't be checked: the live goes on. Reports and staff can still end it.
    if (verdict.needsReview) return { ok: true as const };
    await rpc("wc70_check_done", { p_live: data.liveId, p_ok: verdict.allowed });
    if (!verdict.allowed) {
      await cutEveryone(data.liveId);
      // Leave it for staff to judge. The picture came from somebody's phone, so it never pauses an account by itself.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: live } = await (supabaseAdmin as unknown as SupabaseClient).from("wc70_lives").select("host_id,title").eq("id", data.liveId).maybeSingle();
      if (live) {
        await supabaseAdmin.from("moderation_flags").insert({
          user_id: live.host_id as string, source: "live video", severity: verdict.severity === "critical" ? "critical" : "high", categories: verdict.categories,
          reason: verdict.reason, excerpt: `Public live "${live.title as string}" was stopped`,
        });
      }
    }
    return { ok: true as const };
  });
