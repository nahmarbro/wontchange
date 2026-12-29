import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Phones ask for a whole video just to show its first picture, and Supabase counts every one of those downloads against the plan.
 * Cloudflare doesn't charge for downloads, so videos are watched from a copy in the private bucket "wontchange-videos".
 * The original stays in Supabase. A copy is made the first time somebody opens a video.
 */
type Range = { offset?: number; length?: number; suffix?: number };
type Copy = { size: number; httpEtag: string; range?: Range; body: ReadableStream; httpMetadata?: { contentType?: string } };
export type VideoBucket = {
  get(key: string, options?: { range?: Headers }): Promise<Copy | null>;
  put(key: string, body: ReadableStream, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { limit?: number }): Promise<{ objects: { key: string; uploaded: Date }[] }>;
};

const AT = "/api/video/", WINDOW = 6 * 3600, KEEP_MS = 14 * 86_400_000, MOST_BYTES = 100 * 1024 * 1024;
const text = new TextEncoder();
const secret = () => process.env["SUPABASE_SERVICE_ROLE_KEY"];

/** Links can only be made where the secret is. Without it, videos keep their Supabase links. */
export const isVideo = (path: string) => !!secret() && /\.(mov|mp4|m4v|webm)$/i.test(path);

const key = () => crypto.subtle.importKey("raw", text.encode(`video:${secret()}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Works for 6 to 12 hours. Everybody gets the same link in that time, so a phone that has the video doesn't download it again. */
export async function videoLink(path: string, now = Date.now()) {
  const ends = (Math.floor(now / 1000 / WINDOW) + 2) * WINDOW;
  const mark = hex(await crypto.subtle.sign("HMAC", await key(), text.encode(`${ends}:${path}`)));
  return `${AT}${path.split("/").map(encodeURIComponent).join("/")}?e=${ends}&s=${mark}`;
}

async function allowed(path: string, ends: string, mark: string) {
  if (!/^\d{1,12}$/.test(ends) || !/^[0-9a-f]{64}$/.test(mark) || Number(ends) * 1000 < Date.now()) return false;
  const bytes = Uint8Array.from(mark.match(/../g)!, (b) => parseInt(b, 16));
  return crypto.subtle.verify("HMAC", await key(), bytes, text.encode(`${ends}:${path}`));
}

/** False only when Supabase says the original is gone. Trouble reaching it isn't proof. */
async function stillThere(path: string) {
  try {
    const { data, error } = await supabaseAdmin.storage.from("media").exists(path);
    return data || !error;
  } catch { return true; }
}

const copying = new Set<string>();
async function copy(bucket: VideoBucket, path: string, from: string) {
  if (copying.has(path)) return;
  copying.add(path);
  try {
    const file = await fetch(from);
    if (!file.ok || !file.body || Number(file.headers.get("content-length") ?? 0) > MOST_BYTES) { await file.body?.cancel(); return; }
    await bucket.put(path, file.body, { httpMetadata: { contentType: file.headers.get("content-type") ?? "video/mp4" } });
  } catch (error) { console.error("[WONTCHANGE] Unable to copy a video", error); }
  finally { copying.delete(path); }
}
/** Copies don't outlive a deleted post for long: every one is thrown away after two weeks and made again if it's still wanted. */
async function tidy(bucket: VideoBucket) {
  try {
    const old = (await bucket.list({ limit: 1000 })).objects.filter((o) => o.uploaded.getTime() < Date.now() - KEEP_MS).map((o) => o.key);
    if (old.length) await bucket.delete(old);
  } catch (error) { console.error("[WONTCHANGE] Unable to tidy videos", error); }
}

type Later = (work: Promise<unknown>) => void;
type Runtime = { env?: Record<string, unknown>; waitUntil?: Later };
/** The Worker entry doesn't always get Cloudflare's bindings, so ask the runtime itself. The name is worked out so bundlers and tests leave it alone. */
const runtime = async (): Promise<Runtime> => { const name = ["cloudflare", "workers"].join(":"); return import(/* @vite-ignore */ name); };
export async function videoTools(bindings: Record<string, unknown>, ctx: unknown, ask = runtime): Promise<{ bucket?: VideoBucket; later: Later }> {
  const own = ctx as { waitUntil?: Later } | undefined;
  let found: Runtime = {};
  if (!bindings.VIDEOS || !own?.waitUntil) try { found = await ask(); } catch { /* Not on Cloudflare. */ }
  const later: Later = (work) => { if (own?.waitUntil) own.waitUntil(work); else if (found.waitUntil) found.waitUntil(work); else void work; };
  const bucket = (bindings.VIDEOS ?? found.env?.VIDEOS) as VideoBucket | undefined;
  if (!bucket) console.error("[WONTCHANGE] The video bucket isn't connected, so videos play from Supabase");
  return { bucket, later };
}

/** Throws away the copies of files that were just deleted. The two-week tidy catches any this misses. */
export async function forgetVideos(paths: string[], ask = runtime) {
  const videos = paths.filter(isVideo);
  if (!videos.length) return;
  try {
    const bucket = (await ask()).env?.VIDEOS as VideoBucket | undefined;
    for (let i = 0; bucket && i < videos.length; i += 1000) await bucket.delete(videos.slice(i, i + 1000));
  } catch (error) { console.error("[WONTCHANGE] Unable to throw away video copies", error); }
}

const gone = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

export async function handleVideo(request: Request, bucket: VideoBucket | undefined, later: (work: Promise<unknown>) => void): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const url = new URL(request.url);
  let path: string;
  try { path = decodeURIComponent(url.pathname.slice(AT.length)); } catch { return gone(); }
  if (!isVideo(path) || !(await allowed(path, url.searchParams.get("e") ?? "", url.searchParams.get("s") ?? ""))) return gone();

  const asked = request.headers.get("range"), ranged = !!asked && !request.headers.has("if-range");
  const starting = !ranged || /^bytes=0-/.test(asked!);
  let found: Copy | null = null;
  if (bucket) {
    try {
      const [there, file] = await Promise.all([starting ? stillThere(path) : true, bucket.get(path, ranged ? { range: request.headers } : undefined)]);
      if (!there) { await file?.body.cancel(); if (file) later(bucket.delete(path)); return gone(); }
      found = file;
    } catch (error) {
      if (error instanceof Error && error.message.endsWith("(10039)")) return new Response(null, { status: 416 });
      console.error("[WONTCHANGE] Unable to read a video copy", error);
    }
  }
  if (!found) {
    const { data } = await supabaseAdmin.storage.from("media").createSignedUrl(path, WINDOW);
    if (!data?.signedUrl) return gone();
    if (bucket) later(copy(bucket, path, data.signedUrl));
    return new Response(null, { status: 302, headers: { location: data.signedUrl, "cache-control": "no-store" } });
  }
  if (bucket && Math.random() < 0.005) later(tidy(bucket));

  const headers = new Headers({
    "content-type": found.httpMetadata?.contentType ?? "video/mp4", etag: found.httpEtag, "accept-ranges": "bytes",
    "cache-control": `private, max-age=${WINDOW}`, "x-content-type-options": "nosniff",
  });
  let length = found.size;
  const range = found.range;
  // iPhones won't play a video unless every range they ask for is answered as one, even when it's the whole file.
  const partial = ranged && !!range;
  if (partial) {
    const offset = range.offset ?? Math.max(0, found.size - (range.suffix ?? found.size));
    length = Math.min(range.length ?? found.size, found.size - offset);
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${found.size}`);
  }
  headers.set("content-length", String(length));
  if (request.method === "HEAD") await found.body.cancel();
  return new Response(request.method === "HEAD" ? null : found.body, { status: partial ? 206 : 200, headers });
}
