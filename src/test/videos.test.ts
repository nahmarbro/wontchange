import { afterEach, beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ exists: vi.fn(), sign: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { storage: { from: () => ({ exists: h.exists, createSignedUrl: h.sign }) } } }));
import { keepLinks } from "@/lib/stable-links";
import { handleVideo, isVideo, videoLink, videoTools, type VideoBucket } from "@/lib/videos.server";

const PATH = "member/1-a b.mov", BYTES = new TextEncoder().encode("0123456789");
const stream = (b: Uint8Array) => new Response(b as BodyInit).body!;
function bucketWith(...keys: string[]) {
  const files = new Map(keys.map((k) => [k, BYTES]));
  const bucket = {
    get: vi.fn(async (key: string, o?: { range?: Headers }) => {
      const all = files.get(key), m = /^bytes=(\d+)-(\d*)$/.exec(o?.range?.get("range") ?? "");
      if (!all) return null;
      const offset = m ? Number(m[1]) : 0, length = m && m[2] ? Math.min(Number(m[2]) + 1, all.length) - offset : all.length - offset;
      return { size: all.length, httpEtag: '"x"', range: { offset, length }, httpMetadata: { contentType: "video/quicktime" }, body: stream(all.slice(offset, offset + length)) };
    }),
    put: vi.fn(async (key: string, body: ReadableStream) => { files.set(key, new Uint8Array(await new Response(body).arrayBuffer())); }),
    delete: vi.fn(async (k: string | string[]) => { for (const one of [k].flat()) files.delete(one); }),
    list: vi.fn(async () => ({ objects: [] })),
  };
  return { files, bucket: bucket as unknown as VideoBucket };
}
const work: Promise<unknown>[] = [];
const ask = async (bucket: VideoBucket | undefined, link: string, headers: Record<string, string> = {}, method = "GET") => handleVideo(new Request(`https://app.test${link}`, { headers, method }), bucket, (w) => { work.push(w); });
beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secret");
  vi.spyOn(Math, "random").mockReturnValue(0.9);
  work.length = 0;
  h.exists.mockReset().mockResolvedValue({ data: true, error: null });
  h.sign.mockReset().mockResolvedValue({ data: { signedUrl: "https://db.test/signed.mov" } });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("answers an iPhone's ranges from the copy", async () => {
  const { bucket } = bucketWith(PATH), link = await videoLink(PATH);
  const first = await ask(bucket, link, { range: "bytes=0-1" });
  expect([first.status, first.headers.get("content-range"), await first.text()]).toEqual([206, "bytes 0-1/10", "01"]);
  const whole = await ask(bucket, link, { range: "bytes=0-9" });
  expect([whole.status, whole.headers.get("content-range"), whole.headers.get("content-length")]).toEqual([206, "bytes 0-9/10", "10"]);
  const plain = await ask(bucket, link);
  expect([plain.status, plain.headers.get("content-type"), await plain.text()]).toEqual([200, "video/quicktime", "0123456789"]);
  expect(h.sign).not.toHaveBeenCalled();
});
it("uses the original the first time, and makes a copy for next time", async () => {
  const { bucket, files } = bucketWith(), link = await videoLink(PATH);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(BYTES, { headers: { "content-type": "video/quicktime", "content-length": "10" } })));
  const reply = await ask(bucket, link, { range: "bytes=0-1" });
  expect([reply.status, reply.headers.get("location")]).toEqual([302, "https://db.test/signed.mov"]);
  await Promise.all(work);
  expect(files.has(PATH)).toBe(true);
  expect((await ask(bucket, link, { range: "bytes=0-1" })).status).toBe(206);
});
it("still plays from Supabase when there's no bucket or it's having trouble", async () => {
  const link = await videoLink(PATH), { bucket } = bucketWith(PATH);
  expect((await ask(undefined, link)).status).toBe(302);
  vi.mocked(bucket.get).mockRejectedValueOnce(new Error("down"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
  expect((await ask(bucket, link)).status).toBe(302);
});
it("stops showing a video once the original is deleted, and throws the copy away", async () => {
  const { bucket, files } = bucketWith(PATH);
  h.exists.mockResolvedValue({ data: false, error: new Error("404") });
  expect((await ask(bucket, await videoLink(PATH), { range: "bytes=0-1" })).status).toBe(404);
  await Promise.all(work);
  expect(files.size).toBe(0);
});
it("refuses links that are made up, changed or too old", async () => {
  const { bucket } = bucketWith(PATH, "other/2.mov"), link = await videoLink(PATH);
  for (const bad of [link.split("?")[0]!, link.replace("member/1", "other/1"), link.replace(/e=\d+/, "e=99999999999"), link.replace(/s=.*/, `s=${"0".repeat(64)}`), await videoLink(PATH, Date.now() - 13 * 3_600_000)])
    expect((await ask(bucket, bad)).status).toBe(404);
  expect(bucket.get).not.toHaveBeenCalled();
});
it("gives everybody the same link, and keeps the one on screen", async () => {
  const at = 1_798_400_000_000;
  expect(await videoLink(PATH, at)).toBe(await videoLink(PATH, at + 1000));
  const old = [{ media_url: await videoLink(PATH) }], next = [{ media_url: await videoLink(PATH, Date.now() + 6 * 3_600_000) }];
  expect(next[0]!.media_url).not.toBe(old[0]!.media_url);
  expect(keepLinks(old, next)).toBe(old);
});
it("leaves photos and songs alone", () => {
  expect(["a/1.jpg", "a/1.gif", "a/1.mp3"].some(isVideo)).toBe(false);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  expect(isVideo("a/1.mov")).toBe(false);
});
it("finds the bucket even when the entry isn't given Cloudflare's bindings", async () => {
  const { bucket } = bucketWith(), waitUntil = vi.fn(), job = Promise.resolve();
  const tools = await videoTools({}, undefined, async () => ({ env: { VIDEOS: bucket }, waitUntil }));
  expect(tools.bucket).toBe(bucket);
  tools.later(job);
  expect(waitUntil).toHaveBeenCalledWith(job);
});
