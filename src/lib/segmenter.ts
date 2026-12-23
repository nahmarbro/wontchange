import type { ImageSegmenter } from "@mediapipe/tasks-vision";

// Google's own copies of the model: about 250 KB of numbers, not code. The second is there if the first is down.
const MODELS = [
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite",
  "https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Square/resolve/main/selfie_segmenter.tflite",
];
/** Model files all start the same way, so an error page can't pass for one. */
export const isModel = (b: Uint8Array) => b.length > 50_000 && b.length < 5_000_000 && String.fromCharCode(...b.subarray(4, 8)) === "TFL3";
export async function getModel(get: typeof fetch = fetch): Promise<Uint8Array> {
  for (const url of MODELS) {
    try {
      const r = await get(url, { credentials: "omit", referrerPolicy: "no-referrer" }), bytes = r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
      if (bytes && isModel(bytes)) return bytes;
    } catch { /* Try the next one. */ }
  }
  throw new Error("no model");
}

/** Finds the person in a picture. It runs on this device: no picture leaves it. */
export async function openSegmenter(): Promise<ImageSegmenter> {
  if (import.meta.env.SSR) throw new Error("browser only");
  const [{ ImageSegmenter }, loader, binary, model] = await Promise.all([
    import("@mediapipe/tasks-vision"),
    import("@mediapipe/tasks-vision/vision_wasm_internal.js?url"),
    import("@mediapipe/tasks-vision/vision_wasm_internal.wasm?url"),
    getModel(),
  ]);
  const files = { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default };
  // Each try gets its own copy, because the tool may keep the one it's given.
  const open = (delegate: "GPU" | "CPU") => ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false });
  // iPhones can give a broken outline on the graphics chip. The model is tiny, so the ordinary way is fast enough everywhere.
  return open("CPU").catch(() => open("GPU"));
}

export async function variants(say: (s: string) => void, img: HTMLCanvasElement) {
  const [{ ImageSegmenter }, loader, binary, model] = await Promise.all([import("@mediapipe/tasks-vision"), import("@mediapipe/tasks-vision/vision_wasm_internal.js?url"), import("@mediapipe/tasks-vision/vision_wasm_internal.wasm?url"), getModel()]);
  const t = document.createElement("canvas"), g = t.getContext("webgl2"); say(`webgl2 ${!!g} webgl ${!!document.createElement("canvas").getContext("webgl")} offscreen ${typeof OffscreenCanvas !== "undefined" && !!new OffscreenCanvas(1, 1).getContext("webgl2")} ${g?.getParameter(g.VERSION)}`);
  const files = { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default };
  for (const delegate of ["CPU", "GPU"] as const) for (const own of ["none", "canvas", "canvas+gl", "offscreen"]) for (const kind of ["canvas", "imagedata"]) {
    const name = `${delegate}/${own}/${kind}`;
    try {
      const c = own === "none" ? undefined : own === "offscreen" ? new OffscreenCanvas(1, 1) : document.createElement("canvas"); if (own === "canvas+gl") (c as HTMLCanvasElement).getContext("webgl2");
      const s = await ImageSegmenter.createFromOptions(files, { ...(c ? { canvas: c } : {}), baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false });
      const input = kind === "canvas" ? img : img.getContext("2d")!.getImageData(0, 0, img.width, img.height); let res = "no callback", ms = 0;
      for (let i = 1; i <= 5; i++) { const t0 = performance.now(); s.segmentForVideo(input, i * 50, (r) => { const m = r.confidenceMasks?.at(-1), f = m?.getAsFloat32Array(); res = `${r.confidenceMasks?.length} masks ${m?.width}x${m?.height} avg ${f && (f.reduce((a, b) => a + b, 0) / f.length).toFixed(2)}`; }); ms = performance.now() - t0; }
      say(`OK ${name}: ${res} ${ms.toFixed(0)}ms`); s.close();
    } catch (e) { say(`BAD ${name}: ${e instanceof Error ? e.message.slice(0, 150) : e}`); }
  }
}
