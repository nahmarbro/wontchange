import { useEffect, useRef, useState } from "react";

export const PASTELS = ["#ffc2d9", "#ffd9b8", "#fff1b3", "#c9f2c7", "#b8ecec", "#bfd9ff", "#d6c8ff", "#f7c6f4"];
export type Dot = { x: number; y: number; r: number; speed: number; color: string };
type Bit = { x: number; y: number; vx: number; vy: number; r: number; color: string; age: number };

/** The dot under a finger, a little forgiving because fingers are big. The one in front wins. */
export function dotAt(dots: Dot[], x: number, y: number) {
  for (let i = dots.length - 1; i >= 0; i--) { const d = dots[i]!; if (Math.hypot(d.x - x, d.y - y) <= d.r + 10) return i; }
  return -1;
}

/** Pastel polka dots falling behind the page. Touch one and it pops. */
export function PolkaDots({ colors = PASTELS }: { colors?: string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [popped, setPopped] = useState(0);
  const palette = useRef(colors), repaint = useRef(() => {});
  const picked = colors.join();
  useEffect(() => { palette.current = picked.split(","); repaint.current(); }, [picked]);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let w = 0, h = 0, dots: Dot[] = [], bits: Bit[] = [], frame = 0, last = 0;
    const any = () => palette.current[Math.floor(Math.random() * palette.current.length)]!;
    const make = (y: number): Dot => { const r = 9 + Math.random() ** 1.6 * 34; return { x: Math.random() * w, y, r, speed: 26 + r * 1.1 + Math.random() * 22, color: any() }; };
    const above = () => { const d = make(0); d.y = -d.r - Math.random() * h * 0.35; return d; };
    const circle = (x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
    const paint = () => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) circle(d.x, d.y, d.r, d.color);
      for (const b of bits) { ctx.globalAlpha = Math.max(0, 1 - b.age / 0.55); circle(b.x, b.y, b.r * (1 - b.age), b.color); }
      ctx.globalAlpha = 1;
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      for (let i = 0; i < dots.length; i++) { const d = dots[i]!; d.y += d.speed * dt; if (d.y - d.r > h) dots[i] = above(); }
      for (const b of bits) { b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 520 * dt; }
      bits = bits.filter((b) => b.age < 0.55);
      paint();
      frame = requestAnimationFrame(tick);
    };
    const go = () => { cancelAnimationFrame(frame); if (still.matches) paint(); else if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    const fit = () => {
      const nw = window.innerWidth, nh = window.innerHeight;
      // Phones resize the page when the address bar slides away or the keyboard opens. Only a real change starts over.
      if (dots.length && nw === w && nh <= h) return;
      const fresh = !dots.length || nw !== w;
      w = nw; h = nh;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      el.width = w * scale; el.height = h * scale; el.style.width = `${w}px`; el.style.height = `${h}px`;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (fresh) dots = Array.from({ length: Math.round(Math.min(70, Math.max(26, (w * h) / 12500))) }, () => make(Math.random() * h));
      paint();
    };
    const touch = (e: PointerEvent) => {
      if (e.type === "pointermove" && !e.buttons) return;
      // Typing and buttons come first.
      if (e.target instanceof Element && e.target.closest("[data-dots-stop], header, a, button, input")) return;
      const i = dotAt(dots, e.clientX, e.clientY);
      if (i < 0) return;
      const d = dots[i]!;
      if (!still.matches) for (let n = 0; n < 10; n++) { const a = (n / 10) * Math.PI * 2 + Math.random() * 0.5, v = 90 + Math.random() * 150; bits.push({ x: d.x + Math.cos(a) * d.r * 0.5, y: d.y + Math.sin(a) * d.r * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 3 + d.r * 0.16, color: d.color, age: 0 }); }
      dots[i] = still.matches ? make(Math.random() * h) : above();
      if (still.matches) paint();
      setPopped((p) => p + 1);
    };
    repaint.current = () => { for (const d of dots) if (!palette.current.includes(d.color)) d.color = any(); if (still.matches) paint(); };
    fit(); go();
    window.addEventListener("resize", fit); document.addEventListener("visibilitychange", go); still.addEventListener?.("change", go);
    window.addEventListener("pointerdown", touch); window.addEventListener("pointermove", touch);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit); document.removeEventListener("visibilitychange", go); still.removeEventListener?.("change", go);
      window.removeEventListener("pointerdown", touch); window.removeEventListener("pointermove", touch);
    };
  }, []);
  return (
    <>
      <canvas ref={canvas} aria-hidden className="pointer-events-none fixed left-0 top-0 -z-10" />
      {popped > 0 && <p aria-hidden className="mt-4 text-center font-display text-sm font-bold"><span className="rounded-full bg-background/85 px-4 py-2">{popped} popped</span></p>}
    </>
  );
}
