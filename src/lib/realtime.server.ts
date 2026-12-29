import type { SupabaseClient } from "@supabase/supabase-js";

/** Talks to Cloudflare Realtime and to the database's own checks. Shared by lives and calls. Only runs on the server. */
export const NOT_READY = "Live isn't set up yet.";
export const TROUBLE = "The live connection had a problem. Try again.";

/** Cloudflare Realtime's app id and secret. They live in the Worker's settings and never reach the browser. */
export async function keys() {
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
export async function cloudflare(method: "POST" | "PUT", path: string, body?: unknown): Promise<CloudflareReply> {
  const key = await keys();
  if (!key) throw new Error(NOT_READY);
  const response = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(key.id)}/${path}`, {
    method,
    // Someone whose phone went to sleep can leave Cloudflare waiting for them. Give up before everybody else in line does.
    signal: AbortSignal.timeout(8000),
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
export const inSession = (session: string, action: string) => `sessions/${encodeURIComponent(session)}/${action}`;

/** Cuts tracks off at Cloudflare, so it works even if somebody's phone doesn't cooperate. */
/** For a track on a connection of its own. Saved like this, the database's "cut these off" lists reach it too. */
export const elsewhere = (session: string, mid: string) => `${session}~${mid}`;
export async function cut(session: string | null | undefined, mids: string[]) {
  const by = new Map<string, string[]>();
  for (const m of mids) {
    const at = m.indexOf("~"), from = at < 0 ? session : m.slice(0, at);
    if (from) by.set(from, [...(by.get(from) ?? []), m.slice(at + 1)]);
  }
  await Promise.all([...by].map(([from, list]) => cloudflare("PUT", inSession(from, "tracks/close"), { tracks: list.map((mid) => ({ mid })), force: true }).catch(() => undefined)));
}

export async function rpc<T>(fn: string, args: Record<string, unknown>, fallback = TROUBLE): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await (supabaseAdmin as unknown as SupabaseClient).rpc(fn, args);
  // P0001 is a message written for people in live.sql. Anything else stays out of the page.
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : fallback);
  return r.data as T;
}
