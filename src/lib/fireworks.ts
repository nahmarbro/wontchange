type Kind = "rocket" | "ray" | "willow";
type Spark = { kind: Kind; x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; to: number };

const GOLD = "255,196,92", COLORS = [GOLD, "255,236,200", "150,200,255", GOLD, "255,130,170"];
const pick = <T,>(list: readonly T[], r: number) => list[Math.floor(r * list.length)]!;

/**
 * Fireworks that leave light behind them, like a long exposure photo. They draw on nothing, so put something dark behind.
 * `calm` is one at a time, for inside a card. `sky` is smaller and slower, all over the page, for behind everything. Gives back a function that stops it.
 */
export function runFireworks(el: HTMLCanvasElement, { calm: card = false, sky = false }: { calm?: boolean; sky?: boolean } = {}) {
  const calm = card || sky;
  const ctx = el.getContext("2d");
  if (!ctx || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => {};
  let w = 0, h = 0, frame = 0, fade = 0, last = 0, next = 0, seen = true, sparks: Spark[] = [];
  const fit = () => {
    // Phones say "resize" when the address bar slides away. Same size, so don't wipe the picture.
    if (w && w === el.clientWidth && h === el.clientHeight) return;
    const s = Math.min(sky ? 1 : calm ? 1.5 : 2, devicePixelRatio || 1);
    w = el.clientWidth; h = el.clientHeight; el.width = w * s; el.height = h * s;
    ctx.setTransform(s, 0, 0, s, 0, 0); ctx.lineCap = "round";
  };
  const launch = () => {
    const to = h * (sky ? 0.12 + Math.random() * 0.45 : calm ? 0.16 + Math.random() * 0.2 : 0.14 + Math.random() * 0.32);
    const x = w * (sky ? 0.08 + Math.random() * 0.84 : calm ? 0.45 + Math.random() * 0.42 : 0.14 + Math.random() * 0.72);
    const life = sky ? 1.3 : calm ? 0.9 : 0.75;
    sparks.push({ kind: "rocket", x, y: h, vx: (Math.random() - 0.5) * 30, vy: (to - h) / life, age: 0, life, color: GOLD, to });
  };
  const burst = (x: number, y: number) => {
    const willow = Math.random() < 0.4, color = willow ? GOLD : pick(COLORS, Math.random()), n = sky ? 44 : calm ? 60 : 90;
    const power = Math.min(w, h, 620) * (sky ? 0.95 : calm ? 1.5 : 1.35) * (0.8 + Math.random() * 0.4);
    for (let i = 0; i < n; i++) {
      // Even over a ball, seen flat: that's what gives a real one its depth.
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - (Math.random() * 2 - 1) ** 2), v = power * r * (willow ? 0.8 : 1);
      sparks.push({ kind: willow ? "willow" : "ray", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: (willow ? 2 : 1.2) + Math.random() * 0.6, color: Math.random() < 0.15 ? "255,255,255" : color, to: 0 });
    }
    if (!willow) for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; sparks.push({ kind: "ray", x, y, vx: Math.cos(a) * power * 0.35, vy: Math.sin(a) * power * 0.35, age: 0, life: 0.9, color: "255,255,255", to: 0 }); }
  };
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    if (calm && now - last < 30) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; next -= dt;
    if (next <= 0) { launch(); if (!calm && Math.random() < 0.35) launch(); next = sky ? 2.4 + Math.random() * 1.8 : calm ? 2 + Math.random() * 1.2 : 0.35 + Math.random() * 0.45; }
    // Fading a little every frame never quite reaches nothing and leaves gray streaks, so fade more, less often.
    fade += dt;
    if (fade > 0.06) { ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = `rgba(0,0,0,${1 - Math.exp(-4.5 * fade)})`; ctx.fillRect(0, 0, w, h); fade = 0; }
    ctx.globalCompositeOperation = "lighter";
    const alive: Spark[] = [], going: [number, number][] = [];
    for (const s of sparks) {
      s.age += dt;
      if (s.kind === "rocket" ? s.y <= s.to : s.age >= s.life) { if (s.kind === "rocket") going.push([s.x, s.y]); continue; }
      const x = s.x, y = s.y;
      if (s.kind !== "rocket") { const drag = Math.exp(-(s.kind === "willow" ? 1.9 : 2.8) * dt); s.vx *= drag; s.vy = s.vy * drag + (s.kind === "willow" ? 75 : 55) * dt; }
      s.x += s.vx * dt; s.y += s.vy * dt;
      const left = s.kind === "rocket" ? 0.7 : 1 - s.age / s.life, twinkle = s.kind === "willow" && left < 0.5 ? 0.4 + Math.random() * 0.6 : 1;
      for (const [width, alpha] of [[6, 0.12], [1.6, 0.95]] as const) {
        ctx.lineWidth = width; ctx.strokeStyle = `rgba(${s.color},${alpha * left * twinkle})`;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
      alive.push(s);
    }
    sparks = alive;
    for (const [x, y] of going) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, calm ? 60 : 130);
      glow.addColorStop(0, "rgba(255,240,215,0.8)"); glow.addColorStop(1, "rgba(255,240,215,0)");
      ctx.fillStyle = glow; ctx.fillRect(x - 130, y - 130, 260, 260);
      burst(x, y);
    }
  };
  const go = () => { cancelAnimationFrame(frame); if (seen && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(draw); } };
  // Scrolled away means stopped, so it costs nothing down the feed.
  const watch = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((e) => { seen = e[e.length - 1]!.isIntersecting; go(); });
  fit(); go(); watch?.observe(el);
  window.addEventListener("resize", fit); document.addEventListener("visibilitychange", go);
  return () => { cancelAnimationFrame(frame); watch?.disconnect(); window.removeEventListener("resize", fit); document.removeEventListener("visibilitychange", go); };
}

/** One firework held still, for a picture. The same seed always draws the same one. */
export function stillFirework(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, seed: number) {
  let n = seed;
  const random = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  ctx.save();
  ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 0.7);
  glow.addColorStop(0, `rgba(${color},0.35)`); glow.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = glow; ctx.fillRect(x - size, y - size, size * 2, size * 2);
  for (let i = 0; i < 150; i++) {
    const a = random() * Math.PI * 2, reach = size * Math.sqrt(1 - (random() * 2 - 1) ** 2) * (0.85 + random() * 0.15), white = random() < 0.2, steps = 16;
    let px = x + Math.cos(a) * reach * 0.12, py = y + Math.sin(a) * reach * 0.12;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, out = reach * (0.12 + 0.88 * (1 - (1 - t) ** 2)), qx = x + Math.cos(a) * out, qy = y + Math.sin(a) * out + size * 0.2 * t * t;
      for (const [width, alpha] of [[9, 0.05], [2.4, 0.75]] as const) {
        ctx.lineWidth = width; ctx.strokeStyle = `rgba(${white ? "255,255,255" : color},${alpha * (0.15 + 0.85 * t)})`;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke();
      }
      px = qx; py = qy;
    }
  }
  ctx.restore();
}
