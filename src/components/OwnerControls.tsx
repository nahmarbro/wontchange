import { useEffect, useRef, useState } from "react";

export function Switch({ label, note, on, busy, onChange }: { label: string; note?: string; on: boolean; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center gap-4 text-left text-sm">
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{note && <span className="block text-xs text-muted-foreground">{note}</span>}</span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-foreground" : "bg-foreground/20"}`}><span className={`absolute top-1 size-5 rounded-full transition-[left] ${on ? "left-6 bg-background" : "left-1 bg-foreground"}`} /></span>
    </button>
  );
}
/** Saves once you stop moving, not on every shade you slide past. */
export function Swatch({ label, value, onPick }: { label: string; value: string; onPick: (color: string) => void }) {
  const [now, setNow] = useState<string | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), latest = useRef(onPick);
  latest.current = onPick;
  useEffect(() => () => clearTimeout(timer.current), []);
  const slide = (color: string) => { setNow(color); clearTimeout(timer.current); timer.current = setTimeout(() => { latest.current(color); setNow(null); }, 600); };
  return <label className="relative size-12 shrink-0 cursor-pointer rounded-full border-2 border-border focus-within:outline-2" style={{ background: now ?? value }}><input type="color" aria-label={label} value={now ?? value} onChange={(e) => slide(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" /></label>;
}
