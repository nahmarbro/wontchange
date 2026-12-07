// Only transparent outer areas qualify as a cutout, not incidental internal alpha.
export function hasTransparentEdges(pixels: Uint8ClampedArray, width: number, height: number): boolean {
  if (width < 2 || height < 2 || pixels.length !== width * height * 4) return false;
  let edge = 0, transparent = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x !== 0 && y !== 0 && x !== width - 1 && y !== height - 1) continue;
      edge++;
      if (pixels[(y * width + x) * 4 + 3] <= 32) transparent++;
    }
  }
  return transparent / edge >= 0.15;
}

export async function detectAvatarCutout(src: string): Promise<boolean> {
  if (!/\.(?:png|apng|gif|webp)(?:[?#]|$)|^data:image\/(?:png|apng|gif|webp)[;,]|^blob:/i.test(src)) return false;
  try {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(image, 0, 0, 64, 64);
    return hasTransparentEdges(ctx.getImageData(0, 0, 64, 64).data, 64, 64);
  } catch {
    // Unreadable or cross-origin images retain the safe circular default.
    return false;
  }
}
