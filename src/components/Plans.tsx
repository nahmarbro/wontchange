import { useState } from "react";
import { smallButton } from "@/components/ProfileMinds";
import { By } from "@/components/Together";
import { useActs, useTogether } from "@/components/useTogether";

const time = (at: string) => new Date(at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The next live a friend has planned, on the feed. */
export function NextPlan({ userId }: { userId: string }) {
  const plans = useTogether("plans", userId);
  const { act } = useActs();
  const next = plans.data?.find((p) => !p.mine && Date.parse(p.starts_at) < Date.now() + 2 * 86_400_000);
  if (!next) return null;
  return (
    <section aria-label="Next planned live" className="mt-6 flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm">
      <p className="min-w-0 flex-1"><strong className="block truncate">{next.title}</strong><span className="block truncate text-xs text-muted-foreground">@{next.host.username} goes live {time(next.starts_at)}</span></p>
      <button type="button" disabled={act.isPending} aria-pressed={next.joined} className={smallButton} onClick={() => act.mutate({ act: "join", id: next.id, on: !next.joined })}>{next.joined ? "REMINDER ON" : "REMIND ME"}</button>
    </section>
  );
}

export function Plans({ userId, canPublic }: { userId: string; canPublic: boolean }) {
  const plans = useTogether("plans", userId);
  const [title, setTitle] = useState("");
  const [at, setAt] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [open, setOpen] = useState(false);
  const { save, act, busy } = useActs();
  const field = "w-full rounded-md border border-border bg-background p-3 text-base";
  if (!plans.data) return null;
  return (
    <section aria-label="Planned lives" className="grid grid-cols-1 gap-3">
      <h2 className="font-display text-sm font-bold">Coming up</h2>
      {!plans.data.length && <p className="text-sm text-muted-foreground">Nothing planned yet.</p>}
      {plans.data.map((p) => <article key={p.id} className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-card p-4">
        <By person={p.host} />
        <div><p className="break-words font-bold">{p.title}</p><p className="text-xs text-muted-foreground">{time(p.starts_at)}, {p.is_public ? "public" : "friends"}, {p.going} want a reminder</p></div>
        {p.mine ? <button type="button" disabled={busy} className={`${smallButton} w-fit`} onClick={() => act.mutate({ act: "remove", kind: "plan", id: p.id })}>CANCEL IT</button>
          : <button type="button" disabled={busy} aria-pressed={p.joined} className={`${smallButton} w-fit`} onClick={() => act.mutate({ act: "join", id: p.id, on: !p.joined })}>{p.joined ? "REMINDER ON" : "REMIND ME"}</button>}
      </article>)}
      {!open ? <button type="button" className={`${smallButton} w-fit`} onClick={() => setOpen(true)}>PLAN A LIVE</button> : (
        <form className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (title.trim() && at) save.mutate({ kind: "plan", body: title.trim(), at: new Date(at).toISOString(), isPublic }, { onSuccess: () => { setTitle(""); setAt(""); setOpen(false); } }); }}>
          <input aria-label="Planned live title" maxLength={60} placeholder="What will it be about?" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
          <label className="grid gap-1 text-sm">When<input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={field} /></label>
          {canPublic && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="size-5 accent-primary" />Make it public</label>}
          <p className="text-xs text-muted-foreground">Everyone who wants a reminder gets one when it's time. You still have to tap Go live.</p>
          <button type="submit" disabled={busy || !title.trim() || !at} className="w-fit bg-primary px-5 py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">{save.isPending ? "CHECKING…" : "PLAN IT"}</button>
        </form>
      )}
    </section>
  );
}
