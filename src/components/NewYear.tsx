import { Link, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { clockParts, firstLook, RECAP_TAG, secondsLeft, setFireworks, useFireworks, useMidnight, useNewYear, type NewYearDay } from "@/lib/new-year";
import { useCallDock } from "@/lib/call-dock";
import { useLiveDock } from "@/lib/live-dock";
import { drawRecap, loadRecap } from "@/lib/recap";

const Composer = lazy(() => import("@/components/Composer").then((m) => ({ default: m.Composer })));
const COLORS = ["#ff3b4e", "#ffb800", "#18b663", "#2f8cff", "#ff5fb0"];

/** Bursts in front of the page for a few seconds. Taps go straight through. */
function Fireworks({ seconds = 8 }: { seconds?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string };
    let w = 0, h = 0, frame = 0, last = performance.now(), ran = 0, next = 0, sparks: Spark[] = [];
    const fit = () => { const s = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; el.width = w * s; el.height = h * s; el.style.width = `${w}px`; el.style.height = `${h}px`; ctx.setTransform(s, 0, 0, s, 0, 0); ctx.lineCap = "round"; };
    const burst = () => {
      const x = w * (0.12 + Math.random() * 0.76), y = h * (0.1 + Math.random() * 0.4), n = 44, power = Math.min(w, 700) * (0.45 + Math.random() * 0.3), color = COLORS[Math.floor(Math.random() * COLORS.length)]!;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, v = power * (i % 2 ? 1 : 0.6); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 1.1 + Math.random() * 0.5, color }); }
    };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; ran += dt; next -= dt;
      if (next <= 0 && ran < seconds - 1.6) { burst(); next = 0.35 + Math.random() * 0.4; }
      ctx.clearRect(0, 0, w, h); ctx.lineWidth = 3;
      sparks = sparks.filter((s) => (s.age += dt) < s.life);
      const drag = Math.exp(-2.4 * dt);
      for (const s of sparks) {
        s.vx *= drag; s.vy = s.vy * drag + 90 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
        ctx.globalAlpha = 1 - s.age / s.life; ctx.strokeStyle = s.color;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.06, s.y - s.vy * 0.06); ctx.stroke();
      }
      if (ran < seconds) frame = requestAnimationFrame(draw); else ctx.clearRect(0, 0, w, h);
    };
    fit(); frame = requestAnimationFrame(draw);
    window.addEventListener("resize", fit);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", fit); };
  }, [seconds]);
  return <canvas ref={canvas} aria-hidden data-testid="fireworks" className="wc-ny-fireworks" />;
}

/** The last ten seconds of 2026, over whatever page is open. Lives and calls get the numbers without the fireworks. */
export function NewYearMidnight() {
  const moment = useMidnight(), on = useFireworks();
  const live = useLiveDock().id !== null, call = useCallDock() !== null;
  if (!on || moment === null) return null;
  const here = moment === "2027";
  return (
    <>
      {here && !live && !call && <Fireworks />}
      <div className="wc-ny-midnight" data-here={here}>
        <b key={moment} aria-hidden>{moment}</b>
        {here && <p role="status">Happy New Year</p>}
      </div>
    </>
  );
}

function Countdown() {
  const [left, setLeft] = useState(() => secondsLeft(new Date()));
  useEffect(() => { const t = setInterval(() => setLeft(secondsLeft(new Date())), 250); return () => clearInterval(t); }, []);
  const parts = clockParts(left);
  return (
    <p role="timer" aria-label={`${parts[0]} hours and ${parts[1]} minutes until 2027`} className="wc-ny-clock">
      {parts.map((n, i) => <span key={i} aria-hidden><b>{String(n).padStart(2, "0")}</b>{["hours", "min", "sec"][i]}</span>)}
    </p>
  );
}

type Me = { id: string; username: string; created_at: string };

function RecapPicture({ me }: { me: Me }) {
  const [card, setCard] = useState<{ url: string; file: File } | null>(null);
  const [failed, setFailed] = useState(false), [posting, setPosting] = useState(false), [again, setAgain] = useState(0);
  const { id, username, created_at } = me;
  useEffect(() => {
    let active = true, url = "";
    setCard(null); setFailed(false);
    loadRecap(id, username, created_at).then(drawRecap).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setCard({ url, file: new File([blob], `my-2026-${username}.png`, { type: "image/png" }) });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [id, username, created_at, again]);
  if (failed) return <p role="alert" className="wc-ny-recap">Your 2026 didn't load. <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>Try again</button></p>;
  if (!card) return <p role="status" className="wc-ny-recap">Adding up your year…</p>;
  if (posting) return <div className="wc-ny-composer"><Suspense fallback={<p>Loading…</p>}><Composer userId={id} startWith={`#${RECAP_TAG} `} startFiles={[card.file]} onDone={() => setPosting(false)} /></Suspense></div>;
  return (
    <div className="wc-ny-recap">
      <img src={card.url} alt={`My 2026 card for @${username}`} />
      <div className="wc-ny-actions">
        <button type="button" className="wc-ny-main" onClick={() => setPosting(true)}>Post it</button>
        <a href={card.url} download={card.file.name}>Save picture</a>
      </div>
    </div>
  );
}

export function NewYearCard({ me = null }: { me?: Me | null }) {
  const day = useNewYear();
  return day && <Card day={day} me={me} />;
}

function Card({ day, me }: { day: NewYearDay; me: Me | null }) {
  const on = useFireworks();
  const live = useLiveDock().id !== null, call = useCallDock() !== null;
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [show, setShow] = useState(0), [recap, setRecap] = useState(false);
  useEffect(() => { if (day === "day" && secondsLeft(new Date()) <= -10 && firstLook()) setShow(1); }, [day]);
  useEffect(() => { if (!show) return; const t = setTimeout(() => setShow(0), 8000); return () => clearTimeout(t); }, [show]);
  return (
    <section aria-label={day === "eve" ? "New Year's Eve" : "New Year's Day"} className="wc-ny-card">
      {on && show > 0 && !live && !call && path === "/" && <Fireworks key={show} />}
      <div className="wc-ny-top">
        <div>
          <h2>{day === "eve" ? "Last day of 2026" : "Happy New Year"}</h2>
          <p>{day === "eve" ? "Keep the app open at midnight." : "New year. You won't change."}</p>
        </div>
        {day === "eve" && <Countdown />}
      </div>
      <div className="wc-ny-actions">
        {me && <button type="button" aria-expanded={recap} className="wc-ny-main" onClick={() => setRecap((v) => !v)}>{recap ? "Close" : "See your 2026"}</button>}
        <Link to="/tag/$tag" params={{ tag: RECAP_TAG }}>See everyone's</Link>
        {on && day === "day" && <button type="button" onClick={() => setShow((n) => n + 1)}>Set off fireworks</button>}
        <button type="button" onClick={() => setFireworks(!on)}>{on ? "Turn off fireworks" : "Turn on fireworks"}</button>
      </div>
      {recap && me && <RecapPicture me={me} />}
    </section>
  );
}
