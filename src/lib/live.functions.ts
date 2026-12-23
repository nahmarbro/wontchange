import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { FIT_OPTIONS, GAMES } from "./live-games";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockedMessage } from "./moderation";
import type { SupabaseClient } from "@supabase/supabase-js";

const NOT_READY = "Live isn't set up yet.";
const TROUBLE = "The live connection had a problem. Try again.";
const liveInput = z.object({ liveId: z.string().uuid() });
const sdp = z.string().min(20).max(200_000);
const kind = z.enum(["audio", "video", "screen"]);
const mid = z.string().regex(/^[\w-]{1,32}$/);
type Kind = z.infer<typeof kind>;
type Track = { mid: string; name: string; kind: Kind };

/** Cloudflare Realtime's app id and secret. They live in the Worker's settings and never reach the browser. */
async function keys() {
  let id = process.env["REALTIME_APP_ID"], secret = process.env["REALTIME_APP_SECRET"];
  if (!id || !secret) {
    try {
      const specifier = "cloudflare:" + "workers";
      const { env } = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> };
      if (typeof env?.REALTIME_APP_ID === "string") id = env.REALTIME_APP_ID;
      if (typeof env?.REALTIME_APP_SECRET === "string") secret = env.REALTIME_APP_SECRET;
    } catch {
      // Not running on Cloudflare (tests, local node).
    }
  }
  return id && secret ? { id: id.trim(), secret: secret.trim() } : null;
}

type CloudflareReply = {
  sessionId?: string; errorCode?: string; errorDescription?: string; requiresImmediateRenegotiation?: boolean;
  sessionDescription?: { type: string; sdp: string };
  tracks?: { mid?: string; trackName?: string; errorCode?: string }[];
};
async function cloudflare(method: "POST" | "PUT", path: string, body?: unknown): Promise<CloudflareReply> {
  const key = await keys();
  if (!key) throw new Error(NOT_READY);
  const response = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(key.id)}/${path}`, {
    method,
    headers: { authorization: `Bearer ${key.secret}`, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const reply = (await response.json().catch(() => ({}))) as CloudflareReply;
  const failed = reply.errorCode ?? reply.tracks?.find((t) => t.errorCode)?.errorCode;
  if (!response.ok || failed) {
    console.error("[WONTCHANGE] live media", path.replace(/sessions\/[^/]+/, "sessions/…"), response.status, failed ?? "");
    throw new Error(TROUBLE);
  }
  return reply;
}
const inSession = (session: string, action: string) => `sessions/${encodeURIComponent(session)}/${action}`;

/** Cuts tracks off at Cloudflare, so it works even if somebody's phone doesn't cooperate. */
async function cut(session: string | null | undefined, mids: string[]) {
  if (session && mids.length) await cloudflare("PUT", inSession(session, "tracks/close"), { tracks: mids.map((m) => ({ mid: m })), force: true }).catch(() => undefined);
}

async function rpc<T>(fn: string, args: Record<string, unknown>, fallback = TROUBLE): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  // P0001 is a message written for people in live.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}
async function cutEveryone(liveId: string) {
  const all = await rpc<{ session: string; mids: string[] }[]>("wc70_cutoff", { p_live: liveId });
  await Promise.all(all.map((x) => cut(x.session, x.mids)));
}
async function mySession(userId: string, liveId: string, sending: boolean) {
  const mine = await rpc<{ session: string; voice: boolean } | null>("wc70_session", { p_user: userId, p_live: liveId, p_send: sending });
  if (!mine) throw new Error(sending ? "You're not on camera." : "This live is over.");
  return mine;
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
  .inputValidator((d) => liveInput.parse(d))
  .handler(async ({ data, context }) => {
    // Ask the database first, so nobody can open sessions on lives they can't watch.
    if (!(await rpc<boolean>("wc70_can_watch", { p_user: context.userId, p_live: data.liveId }))) throw new Error("This live is over.");
    const { sessionId } = await cloudflare("POST", "sessions/new");
    if (!sessionId) throw new Error(TROUBLE);
    await rpc("wc70_set_session", { p_user: context.userId, p_live: data.liveId, p_session: sessionId });
    return { ok: true as const };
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

export const receiveLiveTracks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ personId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    const source = await rpc<{ session: string; tracks: Track[] } | null>("wc70_source", { p_user: context.userId, p_live: data.liveId, p_person: data.personId });
    if (!source) throw new Error("They're not on camera.");
    const reply = await cloudflare("POST", inSession(mine.session, "tracks/new"), { tracks: source.tracks.map((t) => ({ location: "remote", sessionId: source.session, trackName: t.name })) });
    const got = (reply.tracks ?? []).flatMap((t) => { const from = source.tracks.find((s) => s.name === t.trackName); return t.mid && from ? [{ mid: t.mid, kind: from.kind }] : []; });
    await rpc("wc70_got", { p_user: context.userId, p_live: data.liveId, p_session: mine.session, p_mids: got.map((g) => g.mid) });
    return { sdp: reply.sessionDescription?.sdp ?? null, tracks: got };
  });

export const finishReceiving = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ sdp }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    await cloudflare("PUT", inSession(mine.session, "renegotiate"), { sessionDescription: { type: "answer", sdp: data.sdp } });
    return { ok: true as const };
  });

export const stopReceiving = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => liveInput.extend({ mids: z.array(mid).min(1).max(8) }).parse(d))
  .handler(async ({ data, context }) => {
    const mine = await mySession(context.userId, data.liveId, false);
    await cut(mine.session, data.mids);
    return { ok: true as const };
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
    const verdict = await moderate(data.body, [], { liveChat: true });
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
    // Couldn't be checked: leave the clock running. Four minutes without a passed check ends the live.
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
