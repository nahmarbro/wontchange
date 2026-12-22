import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { getProfileMinds, savePin } from "@/lib/minds.functions";
import { lasted, type ThenNow } from "@/lib/minds";

export const profileMindsQuery = (userId: string) =>
  ({ queryKey: ["profile-minds", userId], queryFn: () => getProfileMinds({ data: { userId } }), staleTime: 60_000, retry: false }) as const;

export const smallButton = "rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider disabled:opacity-40";
const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** "CHANGED 3 MINDS": how many different people this member has won over. */
export function MindsChangedBadge({ userId }: { userId: string }) {
  const n = useQuery(profileMindsQuery(userId)).data?.minds_changed ?? 0;
  if (!n) return null;
  return <span className="rounded-full border border-primary px-2.5 py-1 text-[10px] font-bold tracking-wider">CHANGED {n} {n === 1 ? "MIND" : "MINDS"}</span>;
}

/** An old caption next to what the person says now. */
export function ThenNowPair({ item }: { item: Pick<ThenNow, "then_text" | "then_at" | "answer" | "now_text"> }) {
  const when = new Date(item.then_at).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-border text-sm">
      <div className="min-w-0 bg-background/60 p-3">
        <p className="text-[10px] font-bold tracking-wider text-muted-foreground">THEN · {when.toUpperCase()}</p>
        <p className={`mt-1.5 line-clamp-4 break-words ${item.answer === "changed" ? "text-muted-foreground line-through" : ""}`}>{item.then_text}</p>
      </div>
      <div className="min-w-0 bg-primary p-3 text-primary-foreground">
        <p className="text-[10px] font-bold tracking-wider opacity-70">NOW</p>
        <p className="mt-1.5 break-words font-bold">{item.answer === "same" ? "Won't change." : item.now_text}</p>
      </div>
    </div>
  );
}

/** The one thing this member has locked in, with the ones that didn't last underneath. */
export function WontChangePin({ userId, own }: { userId: string; own: boolean }) {
  const qc = useQueryClient();
  const minds = useQuery(profileMindsQuery(userId));
  const [editing, setEditing] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [text, setText] = useState("");
  const save = useMutation({
    mutationFn: (body: string | null) => savePin({ data: { body } }),
    onSuccess: (_result, body) => {
      setEditing(false); setText("");
      toast.success(body ? "Locked in." : "Unlocked.");
      void qc.invalidateQueries({ queryKey: ["profile-minds", userId] });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save that.")),
  });
  // Nothing to show if it can't load: the rest of the profile should never depend on this.
  if (!minds.data) return null;
  const { pin, past, then_now } = minds.data;
  if (!pin && !past.length && !then_now.length && !own) return null;
  return (
    <div className="mt-8 grid max-w-md gap-3">
      <section aria-label="Won't change" className="rounded-xl border border-border bg-background/60 p-4 backdrop-blur-md">
        <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-muted-foreground"><Lock aria-hidden className="size-3" />WON'T CHANGE</p>
        {pin && !editing && (
          <>
            <p className="mt-2 break-words font-display text-xl font-extrabold leading-snug">{pin.body}</p>
            <p className="mt-2 text-xs text-muted-foreground">Standing by it for {lasted(pin.created_at)}</p>
          </>
        )}
        {!pin && !editing && <p className="mt-2 text-sm text-muted-foreground">{own ? "Lock in one thing you'll never change your mind about." : "Nothing locked in right now."}</p>}
        {editing && (
          <form className="mt-2 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) save.mutate(text.trim()); }}>
            <textarea aria-label="Something you won't change your mind about" autoFocus rows={2} maxLength={160} placeholder="Vans over Jordans, always." value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-none rounded-md border border-border bg-background p-2 text-base" />
            {pin && <p className="text-xs text-muted-foreground">This ends your current one. It'll show it lasted {lasted(pin.created_at)}.</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={save.isPending || !text.trim()} className={`${smallButton} bg-primary text-primary-foreground`}>{save.isPending ? "CHECKING…" : "LOCK IT IN"}</button>
              <button type="button" disabled={save.isPending} onClick={() => setEditing(false)} className={smallButton}>CANCEL</button>
            </div>
          </form>
        )}
        {(own || past.length > 0) && !editing && (
          <div className="mt-3 flex flex-wrap gap-2">
            {own && <button type="button" onClick={() => setEditing(true)} className={smallButton}>{pin ? "I CHANGED MY MIND" : "LOCK SOMETHING IN"}</button>}
            {own && pin && <button type="button" disabled={save.isPending} onClick={() => save.mutate(null)} className={smallButton}>UNLOCK</button>}
            {past.length > 0 && <button type="button" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)} className={smallButton}>{showPast ? "HIDE" : "WHAT CHANGED"}</button>}
          </div>
        )}
        {showPast && (
          <ul className="mt-3 grid gap-2 border-t border-border pt-3 text-sm">
            {past.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words text-muted-foreground line-through">{p.body}</span>
                <span className="shrink-0 text-xs">lasted {lasted(p.created_at, p.ended_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {then_now.length > 0 && (
        <section aria-label="Then vs. now" className="grid gap-2">
          {then_now.map((item) => <ThenNowPair key={item.post_id} item={item} />)}
        </section>
      )}
    </div>
  );
}
