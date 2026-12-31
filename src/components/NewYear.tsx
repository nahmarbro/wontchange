import { Link, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clockParts, firstLook, RECAP_TAG, secondsLeft, setFireworks, useFireworks, useMidnight, useNewYear, type NewYearDay } from "@/lib/new-year";
import { runFireworks } from "@/lib/fireworks";
import { afterIntro } from "@/lib/intro";
import { useCallDock } from "@/lib/call-dock";
import { useLiveDock } from "@/lib/live-dock";
import { drawRecap, loadRecap } from "@/lib/recap";

const Composer = lazy(() => import("@/components/Composer").then((m) => ({ default: m.Composer })));

function Fireworks({ calm = false }: { calm?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => (canvas.current ? runFireworks(canvas.current, { calm }) : undefined), [calm]);
  return <canvas ref={canvas} aria-hidden data-testid={calm ? "sparks" : "fireworks"} className="wc-ny-fireworks" />;
}

/** Faint fireworks behind the page, the same ones as the card's. Chats, lives and calls stay clear. The card's button turns these off too. */
export function NewYearSky() {
  const day = useNewYear(), on = useFireworks();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const busy = [useLiveDock().id, useCallDock()].some((x) => x !== null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = !!day && on && !busy && path !== "/auth" && !path.startsWith("/messages") && !path.startsWith("/live/");
  useEffect(() => (show && canvas.current ? runFireworks(canvas.current, { sky: true }) : undefined), [show]);
  return show ? <canvas ref={canvas} aria-hidden data-testid="sky" className="wc-ny-sky" /> : null;
}

/** 2026 rolling over into 2027. */
const Year = () => <b aria-hidden className="wc-ny-year">202<span><i>6</i><i>7</i></span></b>;

/** The whole screen goes dark for the fireworks. A tap puts it away. */
function Show({ onClose }: { onClose: () => void }) {
  return (
    <div className="wc-ny-show" onClick={onClose}>
      <Fireworks />
      <div className="wc-ny-words"><Year /><p role="status">Happy New Year</p></div>
    </div>
  );
}

/** The last ten seconds of 2026, over whatever page is open. Lives and calls get the numbers and keep their screen. */
export function NewYearMidnight() {
  const moment = useMidnight(), on = useFireworks();
  const busy = [useLiveDock().id, useCallDock()].some((x) => x !== null);
  const [closed, setClosed] = useState(false);
  useEffect(() => { if (moment === "2027") firstLook(); }, [moment]);
  if (!on || closed || moment === null) return null;
  if (moment === "2027") return busy ? <div className="wc-ny-last" data-busy><div className="wc-ny-words"><Year /><p role="status">Happy New Year</p></div></div> : <Show onClose={() => setClosed(true)} />;
  return (
    <div className="wc-ny-last" data-busy={busy || undefined} style={{ "--dark": (11 - Number(moment)) / 10 } as React.CSSProperties}>
      <svg key={`ring-${moment}`} aria-hidden viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" pathLength="1" /></svg>
      <b key={moment} aria-hidden>{moment}</b>
    </div>
  );
}

function Countdown() {
  const [left, setLeft] = useState(() => secondsLeft(new Date()));
  useEffect(() => { const t = setInterval(() => setLeft(secondsLeft(new Date())), 250); return () => clearInterval(t); }, []);
  const parts = clockParts(left);
  return (
    <p role="timer" aria-label={`${parts[0]} hours and ${parts[1]} minutes until 2027`} className="wc-ny-clock">
      {parts.map((n, i) => <span key={i} aria-hidden>{[...String(n).padStart(2, "0")].map((d, k) => <i key={`${k}${d}`}>{d}</i>)}</span>)}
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
  const busy = [useLiveDock().id, useCallDock()].some((x) => x !== null);
  const [show, setShow] = useState(false), [recap, setRecap] = useState(false);
  // Midnight already had its own show, so opening the app after that gets one too, once.
  useEffect(() => { if (day !== "day" || secondsLeft(new Date()) > -12 || !firstLook()) return; return afterIntro(() => setShow(true)); }, [day]);
  useEffect(() => { if (!show) return; const t = setTimeout(() => setShow(false), 8000); return () => clearTimeout(t); }, [show]);
  return (
    <section aria-label={day === "eve" ? "New Year's Eve" : "New Year's Day"} className="wc-ny-card">
      {on && show && !busy && createPortal(<Show onClose={() => setShow(false)} />, document.body)}
      <div className="wc-ny-face">
        {on && !show && <Fireworks calm />}
        <div className="wc-ny-front">
          {day === "eve" ? <><h2>2027 in</h2><Countdown /></> : <><h2>Happy New Year</h2><p aria-hidden className="wc-ny-clock wc-ny-big">2027</p></>}
          <div className="wc-ny-actions">
            {me && <button type="button" aria-expanded={recap} className="wc-ny-main" onClick={() => setRecap((v) => !v)}>{recap ? "Close" : "See your 2026"}</button>}
            <Link to="/tag/$tag" params={{ tag: RECAP_TAG }}>See everyone's</Link>
            {on && day === "day" && <button type="button" onClick={() => setShow(true)}>Set off fireworks</button>}
            <button type="button" onClick={() => setFireworks(!on)}>{on ? "Turn off fireworks" : "Turn on fireworks"}</button>
          </div>
          {recap && me && <RecapPicture me={me} />}
        </div>
      </div>
    </section>
  );
}
