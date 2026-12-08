import { useEffect, useId, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { MUSIC_LINK_LABEL, musicEmbed, parseMusicLink, type MusicLink } from "@/lib/music-links";

/** Paste a SoundCloud or Spotify song link. Anything from another site is refused. */
export function MusicLinkPicker({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const parsed = value.trim() ? parseMusicLink(value) : null;
  if (!open && !value) {
    return (
      <button type="button" disabled={disabled} className="justify-self-start rounded-full border border-border px-3 py-1.5 text-xs font-medium" onClick={() => setOpen(true)}>
        Link a SoundCloud or Spotify song
      </button>
    );
  }
  return (
    <div className="grid gap-1 text-xs">
      <div className="flex items-center gap-2">
        <input
          aria-label="SoundCloud or Spotify link"
          placeholder="Paste a SoundCloud or Spotify link"
          inputMode="url"
          maxLength={300}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1.5"
        />
        <button type="button" disabled={disabled} className="underline" onClick={() => { onChange(""); setOpen(false); }}>Remove link</button>
      </div>
      {value.trim() && (parsed ? <p className="text-muted-foreground">♪ People can tap it to open the song on {MUSIC_LINK_LABEL[parsed.provider]}.</p> : <p role="alert" className="text-destructive">That isn't a SoundCloud or Spotify song link.</p>)}
    </div>
  );
}

// Only one linked song plays at a time: the one most recently scrolled into view. The others wait with a tap-to-play placeholder.
let activePlayer: string | null = null;
const playerListeners = new Set<() => void>();
function setActivePlayer(id: string) {
  if (activePlayer === id) return;
  activePlayer = id;
  playerListeners.forEach((fn) => fn());
}

/** The song plays right in the post with the official SoundCloud or Spotify player, starting when the post scrolls into view. Links that can't be embedded get an open-on-site button. */
export function MusicLinkChip({ link, compact = false }: { link: MusicLink; compact?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [, rerender] = useState(0);
  const safe = parseMusicLink(link.url);
  const embed = safe && !compact ? musicEmbed(safe, true) : null;
  const canEmbed = !!embed;
  useEffect(() => {
    const fn = () => rerender((n) => n + 1);
    playerListeners.add(fn);
    return () => { playerListeners.delete(fn); if (activePlayer === id) activePlayer = null; };
  }, [id]);
  useEffect(() => {
    const node = box.current;
    if (!canEmbed || !node) return;
    if (typeof IntersectionObserver === "undefined") { setActivePlayer(id); return; }
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setActivePlayer(id); }, { threshold: 0.6 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [canEmbed, id]);
  if (!safe) return null;
  const name = MUSIC_LINK_LABEL[safe.provider];
  if (!embed) {
    return (
      <a href={safe.url} target="_blank" rel="noopener noreferrer nofollow" className={`${compact ? "mt-1" : "mt-3"} inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider hover:bg-muted`}>
        ♪ LISTEN ON {name.toUpperCase()}
        <ExternalLink className="size-3" aria-hidden />
      </a>
    );
  }
  return (
    <div ref={box} className="mt-3" style={{ minHeight: embed.height }}>
      {activePlayer === id ? (
        <iframe
          title={`${name} player`}
          src={embed.src}
          height={embed.height}
          allow="autoplay; encrypted-media; clipboard-write"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className={safe.provider === "soundcloud"
            ? "w-full rounded border-0 grayscale invert"
            : "w-full rounded border-0"}
        />
      ) : (
        <button type="button" onClick={() => setActivePlayer(id)} style={{ height: embed.height }} className={safe.provider === "soundcloud"
          ? "w-full rounded border border-neutral-800 bg-black text-[11px] font-bold tracking-wider text-white"
          : "w-full rounded border border-border text-[11px] font-bold tracking-wider text-muted-foreground"}>
          ▶ {name.toUpperCase()}
        </button>
      )}
    </div>
  );
}
