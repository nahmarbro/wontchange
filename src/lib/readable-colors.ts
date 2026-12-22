import { useEffect, useState } from "react";

type Rgb = [number, number, number];
export type ProfileColors = { bg: string; fg: string; card: string };

const HEX = /^#[0-9a-fA-F]{6}$/;
const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: Rgb | string, b: Rgb | string) {
  const [x, y] = [a, b].map((c) => luminance(typeof c === "string" ? toRgb(c) : c)) as [number, number];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Keeps someone's own colours whenever they can be read. If the text would disappear into the background colour or
 * picture, it switches to light or dark text, plus panels to match. `picture` is the average colour of the picture.
 */
export function readableColors({ bg, fg, card }: ProfileColors, picture: Rgb | null = null): ProfileColors {
  if (![bg, fg, card].every((c) => HEX.test(c))) return { bg, fg, card };
  // The profile lays its background colour over the picture at 25% strength on phones.
  const behind = picture ? (picture.map((v, i) => v * 0.75 + toRgb(bg)[i]! * 0.25) as Rgb) : toRgb(bg);
  if (contrast(fg, bg) >= 3 && contrast(fg, behind) >= 3) return { bg, fg, card };
  const light = contrast("#f5f5f5", behind) >= contrast("#111111", behind);
  const text = light ? "#f5f5f5" : "#111111";
  const panel = (c: string) => (contrast(text, c) >= 4.5 ? c : light ? "#141414" : "#f5f5f5");
  return { bg: panel(bg), fg: text, card: panel(card) };
}

/** The average colour of a picture, or null until it is known (or when it can't be read). */
export function usePictureColor(src: string | null | undefined): Rgb | null {
  const [found, setFound] = useState<{ src: string; rgb: Rgb } | null>(null);
  useEffect(() => {
    if (!src) return;
    let active = true;
    void (async () => {
      try {
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 16;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, 16, 16);
        const { data } = ctx.getImageData(0, 0, 16, 16);
        const sum = [0, 0, 0];
        for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c]! += data[i + c]! * (data[i + 3]! / 255);
        if (active) setFound({ src, rgb: sum.map((v) => v / 256) as Rgb });
      } catch {
        // A picture we can't read just means going by the background colour alone.
      }
    })();
    return () => { active = false; };
  }, [src]);
  return found && found.src === src ? found.rgb : null;
}
