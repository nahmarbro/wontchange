import { useEffect, useRef, useState } from "react";

/** Movie night: red curtains cover the live when you open it, then part. Tap to skip. */
export function Curtains({ on, title }: { on: boolean; title: string }) {
  // Closed from the very first frame, so the live never flashes by before them.
  const [up, setUp] = useState(on), played = useRef(on);
  useEffect(() => {
    if (on && !played.current) { played.current = true; setUp(true); }
  }, [on]);
  useEffect(() => { if (!up) return; const t = setTimeout(() => setUp(false), 4400); return () => clearTimeout(t); }, [up]);
  if (!up) return null;
  return (
    <button type="button" aria-label="Skip the curtains" onClick={() => setUp(false)} className="wc-curtains absolute inset-0 z-40 overflow-hidden text-center">
      <span className="wc-curtain left-0" /><span className="wc-curtain wc-curtain-right right-0" />
      <span className="wc-curtain-top" />
      <span className="wc-curtain-title absolute inset-x-6 top-1/2 block -translate-y-1/2 font-display">
        <span className="block text-4xl font-extrabold tracking-tight sm:text-6xl">MOVIE NIGHT</span>
        <span className="mt-3 block break-words text-lg font-bold text-white sm:text-2xl">{title}</span>
      </span>
    </button>
  );
}
