import type { ImageSegmenter } from "@mediapipe/tasks-vision";
import { livePrefs } from "./live-prefs";
import { steadyTimer } from "./steady-timer";

/** Something people can be told about their background. */
export class BackgroundError extends Error {}

export const BACKDROPS: { id: string; name: string; colors: string[] }[] = [
  { id: "sunset", name: "Sunset", colors: ["#2b1055", "#d53a9d", "#ff9a3c"] }, { id: "ocean", name: "Ocean", colors: ["#021b3a", "#0a6ebd", "#6be5e0"] },
  { id: "aurora", name: "Aurora", colors: ["#06121f", "#12805c", "#a6ff8a"] }, { id: "grape", name: "Grape", colors: ["#1a0b2e", "#7b2ff7", "#f5a8ff"] },
  { id: "black", name: "Black", colors: ["#0a0a0a"] }, { id: "white", name: "White", colors: ["#ffffff"] },
  { id: "pink", name: "Hot pink", colors: ["#ff4f9a"] }, { id: "lime", name: "Lime", colors: ["#c6ff1a"] },
];
const OWN = "wc-backdrop";
export function ownBackdrop(): string | null { try { const s = localStorage.getItem(OWN); return s?.startsWith("data:image/jpeg") ? s : null; } catch { return null; } }
/** Your own picture stays on this device. */
export async function saveOwnBackdrop(file: Blob) {
  const image = await createImageBitmap(file).catch(() => { throw new BackgroundError("That picture can't be opened. Try a different one."); });
  const scale = Math.min(1, 1280 / Math.max(image.width, image.height)), c = document.createElement("canvas");
  c.width = Math.round(image.width * scale); c.height = Math.round(image.height * scale);
  c.getContext("2d")?.drawImage(image, 0, 0, c.width, c.height);
  try { localStorage.setItem(OWN, c.toDataURL("image/jpeg", 0.8)); } catch { throw new BackgroundError("There's no room to keep that picture on this device."); }
  own = null;
}
let own: HTMLImageElement | null = null;
function ownImage() {
  if (!own) { const src = ownBackdrop(); if (!src) return null; own = new Image(); own.src = src; }
  return own.complete && own.naturalWidth ? own : null;
}

const parts = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [0, 177, 64]) as [number, number, number];
/** Color without brightness, so shadows on a green screen still count as green. */
const chroma = (r: number, g: number, b: number): [number, number] => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
/** Makes everything near the key color see-through, and takes its tint off the edges. Strength and softness are 0 to 100. */
export function keyOut(px: Uint8ClampedArray, color: string, strength: number, soft: number) {
  const [kr, kg, kb] = parts(color), [ku, kv] = chroma(kr, kg, kb), near = 8 + strength * 1.1, far = near + 4 + soft * 0.7;
  const green = kg > kr && kg > kb, blue = kb > kr && kb > kg;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!, [u, v] = chroma(r, g, b), d = Math.hypot(u - ku, v - kv);
    if (d >= far * 2) continue;
    if (green) px[i + 1] = Math.min(g, Math.max(r, b)); else if (blue) px[i + 2] = Math.min(b, Math.max(r, g));
    if (d < far) px[i + 3] = d <= near ? 0 : ((d - near) / (far - near)) * 255;
  }
}

let opening: Promise<ImageSegmenter> | null = null, ready: ImageSegmenter | null = null;
function person() {
  opening ??= import("./segmenter").then((m) => m.openSegmenter()).then((s) => (ready = s));
  return opening.catch((e: unknown) => { console.error("[WONTCHANGE] background", e); opening = null; throw new BackgroundError("Couldn't get your background ready on this device. Check your connection and try again, or use a green screen."); });
}
let clock = 0;
const needsPerson = (mode: string) => mode === "blur" || mode === "picture";
const resize = (c: HTMLCanvasElement, w: number, h: number) => { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } };
/** iPhones stop updating a video, and a picture made from a canvas, that isn't on the page. So both sit on it, too small and faint to see. */
function onPage(...parts: HTMLElement[]) {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:.01;pointer-events:none;z-index:2147483000";
  for (const el of parts) { el.style.cssText = "position:absolute;left:0;top:0;width:2px;height:2px"; box.append(el); }
  document.body.append(box);
  return box;
}
/** The first real picture from the camera. */
const firstPicture = (video: HTMLVideoElement) => new Promise<void>((done, fail) => {
  const began = Date.now(), look = () => { if (video.videoWidth && video.readyState >= 2) done(); else if (Date.now() - began > 8000) fail(new BackgroundError("Your camera didn't send a picture. Close other apps that use it, then try again.")); else setTimeout(look, 50); };
  look();
});
const canvas = (w = 1, h = 1) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

type Dressed = { plain: MediaStreamTrack; match: () => string | null };
const dressed = new WeakMap<MediaStreamTrack, Dressed>();
let latest: Dressed | null = null;
/** The camera behind a picture with a changed background. */
export const realTrack = (track: MediaStreamTrack) => dressed.get(track)?.plain ?? track;
/** The color of the wall behind you, from the top corners of the picture. */
export const matchScreen = () => latest?.match() ?? null;

/**
 * Changes what's behind you. Gives the same track back when backgrounds are off.
 * The real room is never shown by accident: frames wait until the person has been found.
 */
export async function dress(plain: MediaStreamTrack): Promise<MediaStreamTrack> {
  if (livePrefs().background === "off") return plain;
  let box: HTMLElement | null = null;
  try {
    if (needsPerson(livePrefs().background)) await person();
    const video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.srcObject = new MediaStream([plain]);
    const out = canvas(640, 480), ctx = out.getContext("2d")!;
    box = onPage(video, out);
    const held = box;
    // Not waited for: on some phones this never answers, even though the picture arrives.
    void video.play().catch(() => undefined);
    await firstPicture(video);
    resize(out, video.videoWidth, video.videoHeight);
    const cut = canvas(), cutCtx = cut.getContext("2d", { willReadFrequently: true })!, me = canvas(), meCtx = me.getContext("2d")!, tiny = canvas(), tinyCtx = tiny.getContext("2d")!, mid = canvas(), midCtx = mid.getContext("2d")!;
    let mask: ImageData | null = null, told = false;
    ctx.fillRect(0, 0, out.width, out.height);

    const blurred = (w: number, h: number) => {
      // Shrinking and stretching is a blur every browser can do quickly.
      const by = 3 + livePrefs().blur * 0.42;
      resize(tiny, Math.max(4, Math.round(w / by)), Math.max(4, Math.round(h / by)));
      resize(mid, Math.max(8, Math.round(w / Math.sqrt(by))), Math.max(8, Math.round(h / Math.sqrt(by))));
      for (const c of [tinyCtx, midCtx, ctx]) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; }
      tinyCtx.drawImage(video, 0, 0, tiny.width, tiny.height); midCtx.drawImage(tiny, 0, 0, mid.width, mid.height); ctx.drawImage(mid, 0, 0, w, h);
    };
    const backdrop = (w: number, h: number) => {
      const picked = livePrefs().backdrop, image = picked === "own" ? ownImage() : null;
      if (image) { const by = Math.max(w / image.naturalWidth, h / image.naturalHeight), iw = image.naturalWidth * by, ih = image.naturalHeight * by; ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih); return; }
      const colors = (BACKDROPS.find((b) => b.id === picked) ?? BACKDROPS[0]!).colors, g = ctx.createLinearGradient(0, 0, 0, h);
      colors.forEach((c, i) => g.addColorStop(colors.length > 1 ? i / (colors.length - 1) : 0, c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    };
    const find = () => {
      const now = clock = Math.max(performance.now(), clock + 1);
      ready!.segmentForVideo(video, now, (result) => {
        // One layer means the person. Two mean the room, then the person.
        const got = result.confidenceMasks?.at(-1);
        if (!got) return;
        const sure = got.getAsFloat32Array();
        if (!mask || mask.width !== got.width || mask.height !== got.height) { mask = new ImageData(got.width, got.height); cut.width = got.width; cut.height = got.height; }
        for (let i = 0; i < sure.length; i++) {
          // Firm up the middle of the edge, and lean on the last frame so the edge doesn't flicker.
          const a = Math.min(1, Math.max(0, (sure[i]! - 0.3) / 0.4)) * 255, at = i * 4 + 3;
          mask.data[at] = mask.data[at]! * 0.35 + a * 0.65;
        }
      });
    };
    const draw = () => {
      const w = video.videoWidth, h = video.videoHeight, mode = livePrefs().background;
      if (video.paused) void video.play().catch(() => undefined);
      if (!w || video.readyState < 2) return;
      resize(out, w, h);
      ctx.globalCompositeOperation = "copy";
      if (mode === "green") {
        resize(cut, w, h);
        mask = null;
        cutCtx.drawImage(video, 0, 0, w, h);
        const frame = cutCtx.getImageData(0, 0, w, h), { keyColor, keyStrength, keySoft } = livePrefs();
        keyOut(frame.data, keyColor, keyStrength, keySoft);
        cutCtx.putImageData(frame, 0, 0); ctx.drawImage(cut, 0, 0);
        ctx.globalCompositeOperation = "destination-over"; backdrop(w, h);
        return;
      }
      if (mode === "off") { ctx.drawImage(video, 0, 0, w, h); return; }
      if (!ready) { void person().catch(() => undefined); blurred(w, h); return; }
      try { find(); } catch (e) { mask = null; if (!told) { told = true; console.error("[WONTCHANGE] background", e); } }
      if (!mask) { blurred(w, h); return; }
      cutCtx.putImageData(mask, 0, 0);
      // Safari ignores blend modes when it draws straight from a video, which would put the whole room back.
      // So the video is only ever copied plainly, and the cutting out happens between two canvases.
      resize(me, w, h);
      meCtx.globalCompositeOperation = "source-over"; meCtx.drawImage(video, 0, 0, w, h);
      meCtx.globalCompositeOperation = "destination-in"; meCtx.imageSmoothingEnabled = true; meCtx.drawImage(cut, 0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      if (mode === "blur") blurred(w, h); else backdrop(w, h);
      ctx.drawImage(me, 0, 0);
    };
    const timer = steadyTimer();
    let on = true;
    const tick = () => { if (!on) return; const began = performance.now(); try { draw(); } catch (e) { console.error("[WONTCHANGE] background", e); } timer.set(tick, Math.max(8, 41 - (performance.now() - began))); };
    tick();
    const track = out.captureStream(24).getVideoTracks()[0]!, stop = track.stop.bind(track);
    // Whoever turns this off turns the camera off too.
    track.stop = () => { on = false; timer.end(); stop(); plain.stop(); video.srcObject = null; held.remove(); if (latest === mine) latest = null; };
    const mine: Dressed = { plain, match: () => {
      const w = video.videoWidth, h = video.videoHeight;
      if (!w) return null;
      const c = canvas(2, 1), x = c.getContext("2d")!, s = Math.round(Math.min(w, h) * 0.12);
      x.drawImage(video, 0, 0, s, s, 0, 0, 1, 1); x.drawImage(video, w - s, 0, s, s, 1, 0, 1, 1);
      const d = x.getImageData(0, 0, 2, 1).data;
      return `#${[0, 1, 2].map((i) => Math.round((d[i]! + d[i + 4]!) / 2).toString(16).padStart(2, "0")).join("")}`;
    } };
    dressed.set(track, mine); latest = mine;
    return track;
  } catch (e) {
    console.error("[WONTCHANGE] background", e);
    box?.remove(); plain.stop();
    throw e instanceof BackgroundError ? e : new BackgroundError("Couldn't change your background. Turn it off in camera settings and try again.");
  }
}

/** The same camera with the background you've picked now. The camera isn't opened again: phones freeze the picture when it is. */
export const redress = (track: MediaStreamTrack) => dress(realTrack(track).clone());
