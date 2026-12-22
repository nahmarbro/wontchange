import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { profileMindsQuery, smallButton } from "@/components/ProfileMinds";
import { qrCode } from "@/lib/qr";
import { readableColors } from "@/lib/readable-colors";

type Look = { username: string; name: string; avatar: string | null; background: string | null; bg: string; fg: string; accent: string; pin: string | null; link: string };
const W = 1080, H = 1350;

async function picture(src: string | null) {
  if (!src) return null;
  try {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = src;
    await image.decode();
    return image;
  } catch {
    return null; // The card still works without a picture that can't be read.
  }
}

function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / scale, sh = h / scale;
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/** Splits text into lines that fit, ending with … when there are too many. */
export function wrapText(measure: (text: string) => number, text: string, width: number, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).flatMap((w) => (measure(w) > width ? [...w].reduce<string[]>((parts, ch) => {
    const last = parts.length - 1;
    if (last >= 0 && measure(parts[last]! + ch) <= width) parts[last] += ch; else parts.push(ch);
    return parts;
  }, []) : [w]))) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= width) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  let last = lines[max - 1]!;
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
  return [...lines.slice(0, max - 1), `${last.trimEnd()}…`];
}

export async function drawCard(look: Look): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  const [avatar, background] = await Promise.all([
    picture(look.avatar), picture(look.background),
    document.fonts?.load("800 90px Syne").catch(() => null), document.fonts?.load("500 40px 'Space Grotesk'").catch(() => null),
  ]);
  const colors = background ? { bg: look.bg, fg: "#ffffff" } : readableColors({ bg: look.bg, fg: look.fg, card: look.bg });
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, W, H);
  if (background) {
    cover(ctx, background, 0, 0, W, H);
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, "rgba(0,0,0,.15)"); shade.addColorStop(0.45, "rgba(0,0,0,.45)"); shade.addColorStop(1, "rgba(0,0,0,.9)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  }
  const pad = 80;
  ctx.fillStyle = colors.fg;
  ctx.textBaseline = "alphabetic";
  ctx.font = "800 40px Syne, sans-serif";
  ctx.fillText("WONTCHANGE", pad, 122);

  ctx.save();
  ctx.beginPath(); ctx.arc(pad + 130, 370, 130, 0, Math.PI * 2); ctx.clip();
  if (avatar) cover(ctx, avatar, pad, 240, 260, 260);
  else {
    ctx.fillStyle = look.accent; ctx.fillRect(pad, 240, 260, 260);
    ctx.fillStyle = readableColors({ bg: look.accent, fg: "#ffffff", card: look.accent }).fg;
    ctx.font = "800 120px Syne, sans-serif"; ctx.textAlign = "center"; ctx.fillText((look.name[0] ?? "").toUpperCase(), pad + 130, 412); ctx.textAlign = "left";
  }
  ctx.restore();

  const measure = (text: string) => ctx.measureText(text).width;
  let size = 110;
  do ctx.font = `800 ${size}px Syne, 'Space Grotesk', sans-serif`; while (measure(look.name) > W - pad * 2 && (size -= 4) > 56);
  ctx.fillText(wrapText(measure, look.name, W - pad * 2, 1)[0] ?? "", pad, 640);
  ctx.font = "500 42px 'Space Grotesk', sans-serif";
  ctx.fillText(`@${look.username}`, pad, 706);
  if (look.pin) {
    ctx.fillStyle = look.accent; ctx.fillRect(pad, 776, 64, 8);
    ctx.fillStyle = colors.fg;
    ctx.font = "500 34px 'Space Grotesk', sans-serif"; ctx.fillText("Won't change:", pad, 842);
    ctx.font = "700 48px 'Space Grotesk', sans-serif";
    wrapText(measure, look.pin, W - pad * 2, 2).forEach((line, i) => ctx.fillText(line, pad, 906 + i * 60));
  }

  const code = qrCode(look.link), box = 260, cell = Math.floor(box / (code.length + 8)), inset = (box - cell * code.length) / 2, x = pad, y = H - pad - box;
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(x, y, box, box, 24); ctx.fill();
  ctx.fillStyle = "#000000";
  code.forEach((row, r) => row.forEach((on, c) => { if (on) ctx.fillRect(Math.round(x + inset) + c * cell, Math.round(y + inset) + r * cell, cell, cell); }));
  ctx.fillStyle = colors.fg;
  ctx.font = "700 44px 'Space Grotesk', sans-serif"; ctx.fillText("Scan to see", x + box + 40, y + box - 74);
  ctx.fillText("my profile", x + box + 40, y + box - 20);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/png"));
}

/** Turns a profile into a picture with a QR code, ready to post anywhere. Made on the phone; nothing is uploaded. */
export function ProfileCard({ userId, ...look }: Omit<Look, "pin" | "link"> & { userId: string }) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<{ url: string; file: File } | null>(null);
  const [failed, setFailed] = useState(false);
  const minds = useQuery({ ...profileMindsQuery(userId), enabled: open });
  const pin = minds.data?.pin?.body ?? null;
  const ready = open && !minds.isPending;
  const key = JSON.stringify([look, pin]);
  useEffect(() => {
    if (!ready) return;
    let active = true, url = "";
    setCard(null); setFailed(false);
    drawCard({ ...look, pin, link: `${window.location.origin}/u/${look.username}` }).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setCard({ url, file: new File([blob], `wontchange-${look.username}.png`, { type: "image/png" }) });
    }, () => { if (active) setFailed(true); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
    // `key` holds every value the card is drawn from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key]);
  const canShare = !!card && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [card.file] });
  async function share() {
    if (!card) return;
    try { await navigator.share({ files: [card.file] }); }
    catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("Couldn't open sharing. Press and hold the picture to save it."); }
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-2 rounded-full border border-border px-3 py-1 text-xs font-medium">Make my card</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] max-w-sm overflow-y-auto">
          <DialogTitle>Your profile card</DialogTitle>
          <DialogDescription>Post it anywhere. Scanning the code opens your profile.</DialogDescription>
          {card ? <img src={card.url} alt={`Profile card for @${look.username} with a QR code`} className="mx-auto max-h-[58dvh] w-auto rounded-xl" /> : <p className="grid h-64 place-items-center text-sm text-muted-foreground">{failed ? "Couldn't make the card. Close this and try again." : "Making your card…"}</p>}
          {card && (
            <div className="flex flex-wrap items-center gap-2">
              {canShare && <button type="button" onClick={() => void share()} className={`${smallButton} bg-primary text-primary-foreground`}>SHARE</button>}
              <a href={card.url} download={card.file.name} className={smallButton}>SAVE PICTURE</a>
              <span className="text-xs text-muted-foreground">Or press and hold the picture.</span>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
