import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { CLIP_SECONDS } from "@/lib/song-clip";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Pick which part of a song people hear. Shorter songs play whole, so there's nothing to pick. */
export function SongClip({ file, start, onStart }: { file: File; start: number; onStart: (start: number) => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  const [length, setLength] = useState(0), [playing, setPlaying] = useState(false);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const last = Number.isFinite(length) ? Math.max(0, length - CLIP_SECONDS) : 0;
  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) { player.pause(); return; }
    document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((m) => { if (m !== player) m.pause(); });
    player.currentTime = start;
    void player.play().catch(() => undefined);
  };
  return (
    <div className="grid gap-2 text-xs">
      <audio ref={audio} src={url} preload="metadata" onLoadedMetadata={(e) => setLength(e.currentTarget.duration)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= start + CLIP_SECONDS) e.currentTarget.pause(); }} />
      <div className="flex items-center gap-3">
        <button type="button" aria-label={playing ? "Pause your clip" : "Listen to your clip"} onClick={toggle} className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">{playing ? <Pause aria-hidden className="size-4 fill-current" /> : <Play aria-hidden className="size-4 fill-current" />}</button>
        {last > 0.5
          ? <label className="grid min-w-0 flex-1 gap-1"><span className="flex justify-between"><span>Pick your {CLIP_SECONDS} seconds</span><span className="tabular-nums">{clock(start)} to {clock(start + CLIP_SECONDS)}</span></span><input type="range" min={0} max={last} step={0.5} value={Math.min(start, last)} onChange={(e) => { audio.current?.pause(); onStart(Number(e.target.value)); }} className="h-8 w-full accent-primary" /></label>
          : <span className="text-muted-foreground">Songs play for up to {CLIP_SECONDS} seconds.</span>}
      </div>
    </div>
  );
}
