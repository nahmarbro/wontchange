import { useState } from "react";

const REASONS = ["Involves a child or minor in an unsafe way", "Nudity or sexual content", "Private photo shared without permission", "Racism, sexism or hate", "Bullying or harassment", "Violence, weapons or self-harm", "Selling or pushing drugs", "Uses my music, photo or work without permission", "Spam, scam or pretending to be someone"];

/** Asks what's wrong right on the page. The iPhone app can't show a browser's own question box. */
export function ReportForm({ busy, onSend, onCancel }: { busy: boolean; onSend: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState(""), [more, setMore] = useState("");
  return (
    <form aria-label="Report" className="mt-3 grid w-full max-w-sm gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); if (reason && !busy) onSend([reason, more.trim()].filter(Boolean).join(": ").slice(0, 300)); }}>
      <select aria-label="What's wrong?" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground">
        <option value="">What's wrong?</option>
        {REASONS.map((r) => <option key={r}>{r}</option>)}
      </select>
      <input aria-label="Anything else?" placeholder="Anything else? (optional)" maxLength={180} value={more} onChange={(e) => setMore(e.target.value)} className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground" />
      <div className="flex gap-3"><button type="submit" disabled={!reason || busy} className="min-h-11 flex-1 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-40">{busy ? "Sending…" : "Send report"}</button><button type="button" onClick={onCancel} className="min-h-11 px-3 text-xs underline">Cancel</button></div>
    </form>
  );
}
