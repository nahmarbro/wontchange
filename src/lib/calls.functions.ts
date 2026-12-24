import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cloudflare, cut, inSession, rpc } from "./realtime.server";

// The database decides everything here: media only moves on an answered call, and only between its two people.
const TROUBLE = "The call had a connection problem. Try again.";
const OVER = "This call is over.";
const callInput = z.object({ callId: z.string().uuid() });
const sdp = z.string().min(20).max(200_000);
const kind = z.enum(["audio", "video"]);
const mid = z.string().regex(/^[\w-]{1,32}$/);
type Track = { mid: string; name: string; kind: z.infer<typeof kind> };

async function mySession(userId: string, callId: string) {
  const session = await rpc<string | null>("wc87_session", { p_user: userId, p_call: callId }, TROUBLE);
  if (!session) throw new Error(OVER);
  return session;
}

export const openCallSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => callInput.parse(d))
  .handler(async ({ data, context }) => {
    // Ask the database first, so nobody can open sessions on calls they aren't on.
    if (!(await rpc<boolean>("wc87_live", { p_user: context.userId, p_call: data.callId }, TROUBLE))) throw new Error(OVER);
    const { sessionId } = await cloudflare("POST", "sessions/new");
    if (!sessionId) throw new Error(TROUBLE);
    if (!(await rpc<boolean>("wc87_set_session", { p_user: context.userId, p_call: data.callId, p_session: sessionId }, TROUBLE))) throw new Error(OVER);
    return { ok: true as const };
  });

export const sendCallTracks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => callInput.extend({ sdp, tracks: z.array(z.object({ mid, kind })).min(1).max(2) }).parse(d))
  .handler(async ({ data, context }) => {
    const session = await mySession(context.userId, data.callId);
    const tracks: Track[] = data.tracks.map((t) => ({ ...t, name: `${t.kind}-${crypto.randomUUID()}` }));
    const reply = await cloudflare("POST", inSession(session, "tracks/new"), {
      sessionDescription: { type: "offer", sdp: data.sdp },
      tracks: tracks.map((t) => ({ location: "local", mid: t.mid, trackName: t.name })),
    });
    if (!reply.sessionDescription) throw new Error(TROUBLE);
    // Hung up while connecting? Then nothing goes out.
    if (!(await rpc<boolean>("wc87_sent", { p_user: context.userId, p_call: data.callId, p_session: session, p_tracks: tracks }, TROUBLE))) {
      await cut(session, tracks.map((t) => t.mid));
      throw new Error(OVER);
    }
    return { sdp: reply.sessionDescription.sdp };
  });

/** The other person's voice and camera. There's nobody else to ask for. */
export const receiveCallTracks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => callInput.parse(d))
  .handler(async ({ data, context }) => {
    const session = await mySession(context.userId, data.callId);
    const source = await rpc<{ session: string; tracks: Track[] } | null>("wc87_source", { p_user: context.userId, p_call: data.callId }, TROUBLE);
    if (!source) throw new Error("They're still connecting.");
    const reply = await cloudflare("POST", inSession(session, "tracks/new"), { tracks: source.tracks.map((t) => ({ location: "remote", sessionId: source.session, trackName: t.name })) });
    const got = (reply.tracks ?? []).flatMap((t) => { const from = source.tracks.find((s) => s.name === t.trackName); return t.mid && from ? [{ mid: t.mid, kind: from.kind }] : []; });
    return { sdp: reply.sessionDescription?.sdp ?? null, tracks: got };
  });

export const finishCallReceiving = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => callInput.extend({ sdp }).parse(d))
  .handler(async ({ data, context }) => {
    await cloudflare("PUT", inSession(await mySession(context.userId, data.callId), "renegotiate"), { sessionDescription: { type: "answer", sdp: data.sdp } });
    return { ok: true as const };
  });

export const stopCallReceiving = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => callInput.extend({ mids: z.array(mid).min(1).max(4) }).parse(d))
  .handler(async ({ data, context }) => {
    await cut(await mySession(context.userId, data.callId), data.mids);
    return { ok: true as const };
  });
