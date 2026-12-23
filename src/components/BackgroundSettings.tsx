import { useState } from "react";
import { BACKDROPS, matchScreen, ownBackdrop, saveOwnBackdrop } from "@/lib/background";
import { onComputer, setLivePrefs, useLivePrefs } from "@/lib/live-prefs";

const MODES = [["off", "None"], ["blur", "Blur"], ["picture", "Background"], ["green", "Green screen"]] as const;
const button = "min-h-11 w-fit rounded-lg bg-foreground/15 px-4 text-sm font-bold disabled:opacity-40";
const Slider = ({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) => <label className="grid grid-cols-[1fr_auto] gap-x-3 text-sm"><span>{label}</span><span className="tabular-nums text-foreground/75">{value}%</span><input type="range" min={0} max={100} value={value} onChange={(e) => onChange(Number(e.target.value))} className="col-span-2 h-8 w-full accent-foreground" /></label>;

/** What shows behind you on camera. */
export function BackgroundSettings() {
  const p = useLivePrefs();
  const [mine, setMine] = useState(() => (typeof window === "undefined" ? null : ownBackdrop()));
  const [error, setError] = useState<string | null>(null);
  const mode = MODES.some(([m]) => m === p.background) ? p.background : "off";
  const add = (file: File) => { setError(null); saveOwnBackdrop(file).then(() => { setMine(ownBackdrop()); setLivePrefs({ backdrop: "own" }); }, (e: unknown) => setError(e instanceof Error ? e.message : "That picture didn't work.")); };
  const tile = (on: boolean) => `h-16 w-full overflow-hidden rounded-lg border-2 ${on ? "border-foreground" : "border-transparent"}`;
  return (
    <div className="grid grid-cols-1 gap-4 text-sm">
      <div role="group" aria-label="Background" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{MODES.map(([m, name]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setLivePrefs({ background: m })} className={`min-h-11 rounded-lg px-2 font-bold ${mode === m ? "bg-foreground text-background" : "bg-foreground/10"}`}>{name}</button>)}</div>
      {mode === "blur" && <Slider label="How blurry" value={p.blur} onChange={(blur) => setLivePrefs({ blur })} />}
      {(mode === "picture" || mode === "green") && <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {mine && <button type="button" aria-label="Your picture" aria-pressed={p.backdrop === "own"} onClick={() => setLivePrefs({ backdrop: "own" })} className={tile(p.backdrop === "own")}><img src={mine} alt="" className="size-full object-cover" /></button>}
        {BACKDROPS.map((b) => <button key={b.id} type="button" aria-label={b.name} aria-pressed={p.backdrop === b.id} onClick={() => setLivePrefs({ backdrop: b.id })} className={tile(p.backdrop === b.id)} style={{ background: b.colors.length > 1 ? `linear-gradient(${b.colors.join(",")})` : b.colors[0] }} />)}
        <label className="grid h-16 cursor-pointer place-items-center rounded-lg bg-foreground/10 px-1 text-center text-xs font-bold focus-within:outline-2">{mine ? "Change picture" : "Your picture"}<input type="file" accept="image/*" aria-label="Use your own picture" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) add(f); }} /></label>
      </div>}
      {error && <p role="alert">{error}</p>}
      {mode === "green" && <>
        <div className="flex flex-wrap items-center gap-3"><button type="button" className={button} onClick={() => { const c = matchScreen(); if (c) { setError(null); setLivePrefs({ keyColor: c }); } else setError("Turn your camera on first, then match the color."); }}>Match my screen's color</button><label className="flex min-h-11 items-center gap-2">Screen color<input type="color" value={/^#[0-9a-f]{6}$/i.test(p.keyColor) ? p.keyColor : "#00b140"} onChange={(e) => setLivePrefs({ keyColor: e.target.value })} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent" /></label></div>
        <Slider label="How much to remove" value={p.keyStrength} onChange={(keyStrength) => setLivePrefs({ keyStrength })} />
        <Slider label="Soft edges" value={p.keySoft} onChange={(keySoft) => setLivePrefs({ keySoft })} />
        <p className="text-xs text-foreground/75">You need a plain green or blue sheet behind you, lit evenly. Don't wear the same color.</p>
      </>}
      {(mode === "blur" || mode === "picture") && <p className="text-xs text-foreground/75">{onComputer() ? "No green screen needed. The first time takes a few seconds to load." : "No green screen needed. This makes your phone work harder, so it may get warm."} Parts of your room can still show for a moment when you move.</p>}
    </div>
  );
}
