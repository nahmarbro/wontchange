import { Link, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { canOpen, CHRISTMAS_TAG, justOpened, openedGifts, saveGifts, setDecorations, untilMidnight, useChristmas, useDecorations, type ChristmasDay } from "@/lib/christmas";
import { afterIntro } from "@/lib/intro";
import { useCallDock } from "@/lib/call-dock";
import { useLiveDock } from "@/lib/live-dock";

const Composer = lazy(() => import("@/components/Composer").then((m) => ({ default: m.Composer })));

const BULBS = ["#ff3b4e", "#ffd400", "#3ddc84", "#45b8ff", "#ff7ebd"];
const GIFTS = [
  { name: "Pink", paper: "#ff7ebd", ribbon: "#ffffff", text: "Message somebody you haven't talked to since summer.", to: "/messages", go: "Open messages" },
  { name: "Yellow", paper: "#ffd400", ribbon: "#2457d6", text: "Put a song on for the whole house.", to: "/music", go: "Open music" },
  { name: "Green", paper: "#1faa59", ribbon: "#ffe9a8", text: "Find a fit you love and tell them.", to: "/explore", go: "Open Explore" },
] as const;

/** Lights under the header and snow behind the page. Chats keep their space, a live hangs its own lights, profiles get snow only, and snow stops while you're on a call or in a live. */
export function ChristmasDecor() {
  const day = useChristmas(), on = useDecorations();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const live = useLiveDock().id !== null, call = useCallDock() !== null;
  if (!day || !on || path.startsWith("/messages") || path.startsWith("/live/")) return null;
  return (
    <>
      {!path.startsWith("/u/") && <Lights />}
      {!live && !call && path !== "/auth" && <Snow />}
    </>
  );
}

/** Says Happy Holidays over whatever page the app opens on, once per visit. */
export function ChristmasHello() {
  const day = useChristmas();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!day || !justOpened()) return;
    return afterIntro(() => setShown(true));
  }, [day]);
  useEffect(() => { if (!shown) return; const t = setTimeout(() => setShown(false), 3400); return () => clearTimeout(t); }, [shown]);
  if (!shown) return null;
  return <div role="status" className="wc-xmas-hello"><Lights /><p>Happy<br />Holidays</p></div>;
}

/** Lights under the top bar of a live. They hold still so the phone can spend itself on the video. */
export function LiveLights() {
  const day = useChristmas(), on = useDecorations();
  return day && on ? <Lights still /> : null;
}

export function Lights({ still = false }: { still?: boolean }) {
  return (
    <div aria-hidden data-testid="lights" data-still={still} className="wc-xmas-lights">
      {Array.from({ length: 48 }, (_, i) => (
        <svg key={i} viewBox="0 0 54 30" width="54" height="30" style={{ color: BULBS[i % BULBS.length], "--d": `${-(i * 7 % 10) * 0.32}s` } as React.CSSProperties}>
          <path d="M0 1 Q27 15 54 1" fill="none" stroke="#2f7d4f" strokeWidth="2" />
          <circle className="wc-xmas-glow" cx="27" cy="18" r="11" fill="currentColor" />
          <rect x="24" y="6.5" width="6" height="5" rx="1" fill="#2f7d4f" />
          <path className="wc-xmas-bulb" d="M27 28c-3-3-5-6-5-10a5 6.5 0 0 1 10 0c0 4-2 7-5 10Z" fill="currentColor" />
        </svg>
      ))}
    </div>
  );
}

function Snow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let w = 0, h = 0, frame = 0, last = 0;
    // Positions are parts of the screen, so turning the phone just spreads the same snow out.
    const flakes = Array.from({ length: Math.min(80, Math.max(36, Math.round(innerWidth / 14))) }, () => { const near = Math.random() ** 2; return { x: Math.random(), y: Math.random(), r: 1 + near * 2.6, v: 22 + near * 46, sway: Math.random() * 6.3, a: 0.35 + near * 0.5 }; });
    const fit = () => { const s = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; el.width = w * s; el.height = h * s; el.style.width = `${w}px`; el.style.height = `${h}px`; ctx.setTransform(s, 0, 0, s, 0, 0); };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, w, h); ctx.fillStyle = "#fff";
      for (const f of flakes) {
        f.y += (f.v * dt) / h;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        ctx.globalAlpha = f.a; ctx.beginPath(); ctx.arc(f.x * w + Math.sin(now / 1400 + f.sway) * 12, f.y * h, f.r, 0, Math.PI * 2); ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    const go = () => { cancelAnimationFrame(frame); if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(draw); } };
    fit(); go();
    window.addEventListener("resize", fit); document.addEventListener("visibilitychange", go);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", fit); document.removeEventListener("visibilitychange", go); };
  }, []);
  return <canvas ref={canvas} aria-hidden data-testid="snow" className="pointer-events-none fixed left-0 top-0 -z-10" />;
}

function Countdown() {
  const [left, setLeft] = useState(() => untilMidnight(new Date()));
  useEffect(() => { const t = setInterval(() => setLeft(untilMidnight(new Date())), 1000); return () => clearInterval(t); }, []);
  return (
    <p role="timer" aria-label={`${left[0]} hours and ${left[1]} minutes until Christmas`} className="wc-xmas-clock">
      {left.map((n, i) => <span key={i} aria-hidden><b>{String(n).padStart(2, "0")}</b>{["hours", "min", "sec"][i]}</span>)}
    </p>
  );
}

function GiftBox({ paper, ribbon }: { paper: string; ribbon: string }) {
  return (
    <svg aria-hidden viewBox="0 0 100 100">
      <rect x="14" y="44" width="72" height="50" rx="5" fill={paper} />
      <rect x="43" y="44" width="14" height="50" fill={ribbon} />
      <g className="wc-xmas-lid">
        <path d="M50 28C38 8 20 12 24 22c3 7 16 7 26 6ZM50 28C62 8 80 12 76 22c-3 7-16 7-26 6Z" fill="none" stroke={ribbon} strokeWidth="6" strokeLinejoin="round" />
        <rect x="8" y="28" width="84" height="19" rx="5" fill={paper} />
        <rect x="8" y="41" width="84" height="6" rx="3" fill="#000" opacity="0.14" />
        <rect x="43" y="28" width="14" height="19" fill={ribbon} />
      </g>
    </svg>
  );
}

/** The present on an announcement, waiting to be unwrapped. */
export const AnnouncementGift = () => <span aria-hidden className="wc-xmas-gift wc-xmas-news-gift" data-open="false" data-locked="false"><GiftBox paper="#ffd400" ribbon="#2457d6" /></span>;

function Gift({ gift, open, locked, burst, picked, onPick }: { gift: (typeof GIFTS)[number]; open: boolean; locked: boolean; burst: boolean; picked: boolean; onPick: () => void }) {
  return (
    <button type="button" className="wc-xmas-gift" data-open={open} data-locked={locked} disabled={locked} aria-pressed={picked} aria-label={`${gift.name} gift${open ? ", opened" : locked ? ", opens at midnight" : ""}`} onClick={onPick}>
      <GiftBox paper={gift.paper} ribbon={gift.ribbon} />
      {burst && <span aria-hidden className="wc-xmas-burst">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ "--a": `${i * 25.7}deg`, "--far": `${52 + (i % 3) * 16}px`, background: BULBS[i % BULBS.length] } as React.CSSProperties} />)}</span>}
      <span aria-hidden className="wc-xmas-tag">{open ? "Opened" : locked ? "Midnight" : "Open"}</span>
    </button>
  );
}

export function ChristmasCard({ userId = null }: { userId?: string | null }) {
  const day = useChristmas();
  return day && <Card day={day} userId={userId} />;
}

function Card({ day, userId }: { day: ChristmasDay; userId: string | null }) {
  const [opened, setOpened] = useState(openedGifts);
  const [picked, setPicked] = useState<number | null>(null), [fresh, setFresh] = useState<number | null>(null);
  const [posting, setPosting] = useState(false);
  const decorations = useDecorations();
  const pick = (i: number) => {
    if (!canOpen(day, opened, i)) return;
    setPicked(i);
    if (opened.includes(i)) return;
    const next = [...opened, i];
    setOpened(next); saveGifts(next); setFresh(i);
  };
  const gift = picked === null ? null : GIFTS[picked]!;
  return (
    <section aria-label={day === "eve" ? "Christmas Eve" : "Christmas"} className="wc-xmas-card">
      <div className="wc-xmas-top">
        <div>
          <h2>{day === "eve" ? "Christmas Eve" : "Merry Christmas"}</h2>
          <p>{day === "eve" ? (opened.length ? "The rest open at midnight." : "You get to open one tonight.") : "Some things won't change. Open all three."}</p>
        </div>
        {day === "eve" && <Countdown />}
      </div>
      <div className="wc-xmas-gifts">
        {GIFTS.map((g, i) => <Gift key={g.name} gift={g} open={opened.includes(i)} locked={!canOpen(day, opened, i)} burst={fresh === i} picked={picked === i} onPick={() => pick(i)} />)}
      </div>
      <div aria-live="polite">
        {gift && <div key={gift.name} className="wc-xmas-note"><p>{gift.text}</p><Link to={gift.to}>{gift.go}</Link></div>}
      </div>
      <div className="wc-xmas-actions">
        {userId && <button type="button" aria-expanded={posting} onClick={() => setPosting((v) => !v)} className="wc-xmas-post">{posting ? "Close" : "Post your Christmas fit"}</button>}
        <Link to="/tag/$tag" params={{ tag: CHRISTMAS_TAG }}>See everyone's</Link>
        <button type="button" aria-pressed={decorations} onClick={() => setDecorations(!decorations)}>{decorations ? "Turn off snow" : "Turn on snow"}</button>
      </div>
      {posting && userId && <div className="wc-xmas-composer"><Suspense fallback={<p>Loading…</p>}><Composer userId={userId} startWith={`#${CHRISTMAS_TAG} `} onDone={() => setPosting(false)} /></Suspense></div>}
    </section>
  );
}
