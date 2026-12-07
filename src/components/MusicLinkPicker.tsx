import { useState } from "react";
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

/** Plays the song inside the app with the official SoundCloud or Spotify player (loaded only after a tap), with a link to open it on the site. */
export function MusicLinkChip({ link }: { link: MusicLink }) {
  const [playing, setPlaying] = useState(false);
  const safe = parseMusicLink(link.url);
  if (!safe) return null;
  const embed = musicEmbed(safe);
  const name = MUSIC_LINK_LABEL[safe.provider];
  return (
    <div className="mt-3 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {embed && (
          <button type="button" aria-expanded={playing} onClick={() => setPlaying(!playing)} className="inline-flex items-center gap-2 rounded-full bg-primary px-3 py-1.5 text-[11px] font-bold tracking-wider text-primary-foreground">
            {playing ? "■ CLOSE PLAYER" : `▶ PLAY ${name.toUpperCase()}`}
          </button>
        )}
        <a href={safe.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider hover:bg-muted">
          {embed ? `OPEN IN ${name.toUpperCase()}` : `♪ LISTEN ON ${name.toUpperCase()}`}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>
      {embed && playing && (
        <iframe
          title={`${name} player`}
          src={embed.src}
          height={embed.height}
          loading="lazy"
          allow="autoplay; encrypted-media; clipboard-write"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className="w-full rounded border-0"
        />
      )}
    </div>
  );
}
