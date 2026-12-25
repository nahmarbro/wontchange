import { useEffect, useRef, useState } from "react";
import { ChevronDown, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { clipEnded, clipLength } from "@/lib/song-clip";
import { MUSIC_LINK_LABEL, parseMusicLink, type MusicLink } from "@/lib/music-links";

const PILL = "relative inline-flex h-9 max-w-full items-center rounded-full bg-background/55 text-foreground backdrop-blur-md";
const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

function Disc({ art, spinning, className = "size-6" }: { art: string | null; spinning: boolean; className?: string }) {
  return (
    <span aria-hidden="true" data-paused={!spinning} className={`wc-disc grid shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-card ${className}`}>
      {art ? <img src={art} alt="" className="size-full object-cover" /> : <span className="size-1.5 rounded-full bg-foreground" />}
    </span>
  );
}

/** The song on a profile, as one small pill: tap to play, open the arrow for seek and volume. Progress runs around the edge. */
export function SongPill({ url, title, art }: { url: string; title: string; art: string | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [volume, setVolume] = useState(1);
  const [offscreen, setOffscreen] = useState(false);
  const name = title || "Profile song";

  useEffect(() => {
    const player = audio.current;
    setPlaying(false); setTime(0); setLength(0);
    return () => { player?.pause(); };
  }, [url]);
  useEffect(() => {
    const node = pill.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) { player.pause(); return; }
    try {
      await player.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) toast.error("This song couldn't play.");
    }
  }

  const progress = length > 0 ? Math.min(100, (time / length) * 100) : 0;
  const label = `${playing ? "Pause" : "Play"} ${name}`;
  return (
    <div className="mt-3 w-fit max-w-full">
      <audio
        key={url}
        ref={audio}
        src={url}
        preload="none"
        onPlay={(event) => {
          setPlaying(true);
          document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((media) => { if (media !== event.currentTarget) media.pause(); });
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setTime(0); }}
        onLoadedMetadata={(event) => setLength(clipLength(event.currentTarget.duration))}
        onTimeUpdate={(event) => { if (clipEnded(event.currentTarget)) event.currentTarget.pause(); setTime(event.currentTarget.currentTime); }}
      />
      <div ref={pill} className={PILL}>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible" fill="none">
          <rect x="0.75" y="0.75" rx="17.25" stroke="var(--border)" strokeWidth="1.5" style={{ width: "calc(100% - 1.5px)", height: "calc(100% - 1.5px)" }} />
          {progress > 0 && <rect x="0.75" y="0.75" rx="17.25" pathLength={100} strokeDasharray={`${progress} 100`} stroke="var(--primary)" strokeWidth="1.5" style={{ width: "calc(100% - 1.5px)", height: "calc(100% - 1.5px)" }} />}
        </svg>
        <button type="button" aria-label={label} onClick={() => void toggle()} className="flex h-full min-w-0 items-center gap-2 rounded-full pl-1.5 pr-1">
          <Disc art={art} spinning={playing} />
          <span className="min-w-0 max-w-44 truncate text-xs font-medium">{name}</span>
          <span aria-hidden="true" data-paused={!playing} className="wc-bars flex h-3 shrink-0 items-end gap-0.5"><i /><i /><i /></span>
        </button>
        <button type="button" aria-label="Song controls" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="grid h-full w-8 shrink-0 place-items-center rounded-full text-muted-foreground">
          <ChevronDown aria-hidden className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="mt-2 flex w-64 max-w-full items-center gap-3 rounded-2xl border border-border bg-background/70 p-3 backdrop-blur-md">
          <Disc art={art} spinning={playing} className="size-14" />
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 text-[11px] text-muted-foreground">
            <input type="range" aria-label="Seek" min={0} max={length || 1} step="any" disabled={!length} value={Math.min(time, length || 1)} onChange={(e) => { const t = Number(e.target.value); if (audio.current) audio.current.currentTime = t; setTime(t); }} className="h-4 w-full accent-primary" />
            <span className="flex justify-between tabular-nums"><span>{clock(time)}</span><span>{clock(length)}</span></span>
            <label className="flex items-center gap-2">Volume
              <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={volume} onChange={(e) => { const v = Number(e.target.value); if (audio.current) audio.current.volume = v; setVolume(v); }} className="h-4 min-w-0 flex-1 accent-primary" />
            </label>
          </div>
        </div>
      )}
      {offscreen && (playing || time > 0) && (
        <button type="button" aria-label={label} onClick={() => void toggle()} className="fixed bottom-5 right-5 z-30 grid size-12 place-items-center rounded-full shadow-lg">
          <Disc art={art} spinning={playing} className="size-12" />
          <span className="absolute grid size-6 place-items-center rounded-full bg-background/75">{playing ? <Pause aria-hidden className="size-3" /> : <Play aria-hidden className="size-3" />}</span>
        </button>
      )}
    </div>
  );
}

/** A linked SoundCloud or Spotify song. The official player is big, so it stays folded away until someone taps the pill. */
export function LinkedSongPill({ link, art }: { link: MusicLink; art: string | null }) {
  const [open, setOpen] = useState(false);
  const safe = parseMusicLink(link.url);
  if (!safe) return null;
  const site = MUSIC_LINK_LABEL[safe.provider];
  return (
    <div className="mt-3 max-w-full">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${PILL} gap-2 border border-border pl-1.5 pr-3 text-xs font-medium`}>
        <Disc art={art} spinning={open} />
        {open ? "Close player" : `Play on ${site}`}
        <ChevronDown aria-hidden className={`size-3.5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="max-w-md"><MusicLinkChip link={link} /></div>}
    </div>
  );
}
