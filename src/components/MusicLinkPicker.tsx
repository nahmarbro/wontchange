import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { MUSIC_LINK_LABEL, parseMusicLink, type MusicLink } from "@/lib/music-links";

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

/** A tap-through button that opens the song straight on SoundCloud or Spotify. */
export function MusicLinkChip({ link }: { link: MusicLink }) {
  const safe = parseMusicLink(link.url);
  if (!safe) return null;
  return (
    <a href={safe.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider hover:bg-muted">
      ♪ LISTEN ON {MUSIC_LINK_LABEL[safe.provider].toUpperCase()}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}
