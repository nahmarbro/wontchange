import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { NearViewport } from "@/components/NearViewport";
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

/** The song plays right in the post with the official SoundCloud or Spotify player, loaded when it scrolls near. Links that can't be embedded get an open-on-site button. */
export function MusicLinkChip({ link }: { link: MusicLink }) {
  const safe = parseMusicLink(link.url);
  if (!safe) return null;
  const embed = musicEmbed(safe);
  const name = MUSIC_LINK_LABEL[safe.provider];
  if (!embed) {
    return (
      <a href={safe.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider hover:bg-muted">
        ♪ LISTEN ON {name.toUpperCase()}
        <ExternalLink className="size-3" aria-hidden />
      </a>
    );
  }
  return (
    <div className="mt-3">
      <NearViewport minHeight={embed.height} margin="400px 0px">
        <iframe
          title={`${name} player`}
          src={embed.src}
          height={embed.height}
          loading="lazy"
          allow="autoplay; encrypted-media; clipboard-write"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className="w-full rounded border-0"
        />
      </NearViewport>
    </div>
  );
}
