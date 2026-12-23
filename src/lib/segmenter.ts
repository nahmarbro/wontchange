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
  // Loading isn't proof it works, so each way has to get through one picture. Its own canvas on the page's side, because iPhones are unreliable with the hidden kind.
  const open = async (delegate: "GPU" | "CPU") => {
    const tool = await ImageSegmenter.createFromOptions(files, { canvas: document.createElement("canvas"), baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false });
    try {
      const blank = document.createElement("canvas"); blank.width = blank.height = 64; blank.getContext("2d")!.fillRect(0, 0, 64, 64);
      let worked = false;
      tool.segmentForVideo(blank, 1, (result) => { worked = !!result.confidenceMasks?.at(-1)?.getAsFloat32Array().length; });
      if (!worked) throw new Error(`no outline from ${delegate}`);
      return tool;
    } catch (e) { tool.close(); throw e; }
  };
  // The model is tiny, so the ordinary way is fast enough, and phones agree on it more than on the graphics chip.
  return open("CPU").catch((e: unknown) => { console.error("[WONTCHANGE] background", e); return open("GPU"); });
}
