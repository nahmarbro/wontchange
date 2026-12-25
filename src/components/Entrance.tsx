import { useEffect, useRef, useState } from "react";

/** Dots in the owner's colors rain down behind their name for a few seconds. It never blocks a tap. */
export function Entrance({ name, line, colors, onDone }: { name: string; line?: string; colors: string[]; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), done = useRef(onDone);
  done.current = onDone;
  const [palette] = useState(colors);
  useEffect(() => {
    const end = setTimeout(() => done.current(), 3400);
    const el = canvas.current, ctx = el?.getContext("2d");
    let frame = 0;
    if (el && ctx && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight, scale = Math.min(2, devicePixelRatio || 1);
      el.width = w * scale; el.height = h * scale; ctx.scale(scale, scale);
      const bits = Array.from({ length: Math.min(160, Math.round(w / 5)) }, () => ({ x: Math.random() * w, y: -20 - Math.random() * h * 0.9, r: 3 + Math.random() * 9, v: h * (0.5 + Math.random() * 0.45), sway: Math.random() * 6, color: palette[Math.floor(Math.random() * palette.length)]! }));
      const start = performance.now();
      const draw = (now: number) => {
        const t = (now - start) / 1000;
        ctx.clearRect(0, 0, w, h);
        ctx.globalAlpha = Math.max(0, Math.min(1, (3.3 - t) * 2));
        for (const b of bits) { ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(b.x + Math.sin(t * 2 + b.sway) * 14, b.y + b.v * t, b.r, 0, Math.PI * 2); ctx.fill(); }
        if (t < 3.3) frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }
    return () => { clearTimeout(end); cancelAnimationFrame(frame); };
  }, [palette]);
  return (
    <div role="status" className="wc-live-over pointer-events-none absolute inset-0 z-[25] overflow-hidden">
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
      <p className="wc-entrance absolute inset-x-6 top-[38%] text-center font-display text-white" style={{ "--o1": colors[0], "--o2": colors[1], "--o3": colors[2] } as React.CSSProperties}>
        <span className="wc-owner-name block break-words text-5xl font-extrabold tracking-tight sm:text-7xl">{name}</span>
        {line && <span className="mt-2 block text-base font-bold sm:text-xl">{line}</span>}
      </p>
    </div>
  );
}
