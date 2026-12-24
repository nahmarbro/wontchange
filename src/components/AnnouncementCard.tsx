import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { aboutHolidays, announcementButton, announcementColor, headlineSize, readAnnouncement, withLinks } from "@/lib/announcement";
import { AnnouncementGift, Lights } from "@/components/Christmas";
import { useChristmas } from "@/lib/christmas";

// A new tab, so tapping one never hangs up a live or a call.
const Linked = ({ text }: { text: string }) => <>{withLinks(text).map((w, i) => w.href ? <a key={i} href={w.href} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-4">{w.text}</a> : w.text)}</>;

/** What everybody sees when the owner announces something: a card at the top that opens into a poster. */
export function AnnouncementCard({ id, text, onClose, onReading }: { id: string; text: string; onClose: () => void; /** Somebody is reading, so don't put it away. */ onReading?: (reading: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const closer = useRef<HTMLButtonElement>(null);
  const christmas = useChristmas() !== null && aboutHolidays(text);
  const { title, parts } = readAnnouncement(text);
  const names = parts.flatMap((p) => p.title ?? []);
  const short = !names.length && text.length <= 220;
  const heading = title ?? "App update";
  const words = parts.map((p) => p.body).join("\n\n");
  const { rest, button } = short ? announcementButton(words) : { rest: words, button: null };

  useEffect(() => {
    if (!open) return;
    onReading?.(true);
    closer.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, onReading]);

  const theme = { "data-christmas": christmas || undefined, style: { "--news": announcementColor(id) } as React.CSSProperties };

  if (!open) return (
    <aside
      aria-label="App update"
      aria-live="polite"
      {...theme}
      onFocus={() => onReading?.(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onReading?.(false); }}
      className="wc-news-card"
    >
      <div className="wc-news-face">
        {christmas && <Lights />}
        <button type="button" aria-label="Dismiss announcement" className="wc-news-x" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        <p className="wc-news-from"><img src="/icon-192.png" alt="" />Wontchange</p>
        <h2 style={{ fontSize: headlineSize(heading, 2.25) }}>{heading}</h2>
        {names.length > 0
          ? <ul className="wc-news-names">{names.slice(0, 4).map((n, i) => <li key={i}>{n}</li>)}{names.length > 4 && <li>+{names.length - 4} more</li>}</ul>
          : rest && <p className={short ? "wc-news-words" : "wc-news-words wc-news-start"}><Linked text={rest} /></p>}
        {button && <div className="wc-news-row"><a href={button.href} target="_blank" rel="noopener noreferrer" className="wc-news-go">{button.label}</a></div>}
        {!short && (
          <div className="wc-news-row">
            <button type="button" aria-expanded={false} className="wc-news-go" onClick={() => setOpen(true)}>{christmas ? "Unwrap it" : "See what's new"}</button>
            {christmas && <AnnouncementGift />}
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <div className="wc-news-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-label={heading} {...theme} className="wc-news-sheet">
        <button ref={closer} type="button" aria-label="Dismiss announcement" className="wc-news-x" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        <div className="wc-news-scroll" tabIndex={0}>
          <header className="wc-news-hero">
            {christmas && <Lights />}
            <h2 style={{ fontSize: headlineSize(heading, 4) }}>{heading}</h2>
          </header>
          <div className="wc-news-parts">
            {parts.map((p, i) => p.title
              ? <article key={i} className="wc-news-part" style={{ background: announcementColor(id, i + 1), "--i": Math.min(i, 8) } as React.CSSProperties}><h3 style={{ fontSize: headlineSize(p.title, 1.375) }}>{p.title}</h3>{p.body && <p><Linked text={p.body} /></p>}</article>
              : <p key={i} className="wc-news-plain"><Linked text={p.body} /></p>)}
          </div>
        </div>
        <div className="wc-news-foot"><button type="button" className="wc-news-go" onClick={onClose}>Got it</button></div>
      </section>
    </div>
  );
}
