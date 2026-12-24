export const COVER_BUCKET = "track-covers";
/** The most a cover may weigh as text on its way to the server. About 370 KB as a picture. */
export const COVER_MAX_TEXT = 500_000;
const SIDE = 640;

/** Any photo off a phone as a small square, cut from the middle. */
export async function squareCover(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const from = Math.min(image.naturalWidth, image.naturalHeight), side = Math.min(SIDE, from);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx || !side) throw new Error("empty");
    // See-through parts would turn black.
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, side, side);
    ctx.drawImage(image, (image.naturalWidth - from) / 2, (image.naturalHeight - from) / 2, from, from, 0, 0, side, side);
    for (const quality of [0.86, 0.7, 0.5]) {
      const text = canvas.toDataURL("image/jpeg", quality);
      if (text.length <= COVER_MAX_TEXT) return text;
    }
    throw new Error("too big");
  } catch {
    throw new Error("That picture didn't open. Try a different one.");
  } finally { URL.revokeObjectURL(url); }
}
