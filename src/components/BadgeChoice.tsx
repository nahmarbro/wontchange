import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { liveRpc } from "@/components/useLiveRoom";
import { BADGE_CHANGED } from "@/components/wontchange-v63-badges";

/** Switch between your own verification logo and the basic one. Only shows if you have your own. */
export function BadgeChoice({ userId }: { userId: string }) {
  const qc = useQueryClient(), key = ["my-badge", userId];
  const choice = useQuery({ queryKey: key, queryFn: async () => ((await liveRpc("wc77_my_badge")) as "own" | "basic" | null) ?? null, retry: false });
  const [busy, setBusy] = useState(false);
  if (!choice.data) return null;
  const pick = async (next: "own" | "basic") => {
    if (busy || next === choice.data) return;
    setBusy(true);
    try {
      await liveRpc("wc77_use_my_badge", { p_own: next === "own" });
      qc.setQueryData(key, next);
      window.dispatchEvent(new CustomEvent(BADGE_CHANGED));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't switch your logo. Try again."); }
    finally { setBusy(false); }
  };
  return (
    <section className="mt-5">
      <h2 id="badge-choice" className="text-sm font-bold">Verification logo</h2>
      <div role="group" aria-labelledby="badge-choice" className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {([["basic", "Basic"], ["own", "My own"]] as const).map(([id, name]) => <button key={id} type="button" disabled={busy} aria-pressed={choice.data === id} onClick={() => void pick(id)} className={`min-h-11 rounded-full text-sm font-bold ${choice.data === id ? "bg-foreground text-background" : ""}`}>{name}</button>)}
      </div>
    </section>
  );
}
