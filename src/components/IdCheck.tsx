import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getIdState, idCheckStatus, startIdCheck } from "@/lib/id-check.functions";

/** After the birth date, in the states that ask for more: a one-time ID check done by Stripe. */
export function IdCheck({ userId }: { userId: string }) {
  const qc = useQueryClient(), read = useServerFn(getIdState), begin = useServerFn(startIdCheck);
  const state = useQuery({ queryKey: ["id-state", userId], queryFn: () => read(), staleTime: 60 * 60_000, retry: 1, refetchInterval: (q) => (q.state.data?.step === "checking" ? 4000 : false) });
  const start = useMutation({ mutationFn: () => begin(), onSuccess: ({ url }) => { if (url) window.location.assign(url); else void state.refetch(); } });
  const now = state.data;
  // They're told on the birth date screen, which already covers a paused account.
  const under = now?.step === "under";
  useEffect(() => { if (under) void qc.invalidateQueries({ queryKey: ["age-state", userId] }); }, [under, qc, userId]);
  if (!now || under || now.step === "off" || now.step === "passed") return null;
  const wait = now.step === "checking", failure = start.error ?? (state.isError ? state.error : null);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="id-title" className="fixed inset-0 z-[2147483000] grid place-items-center overflow-y-auto bg-background p-4">
      <div className="w-full max-w-md rounded-3xl border border-border p-6 sm:p-8">
        <h1 id="id-title" className="font-display text-4xl font-extrabold tracking-tight">{wait ? "CHECKING YOUR ID." : "SHOW YOUR ID."}</h1>
        <p className="mt-4 text-sm text-muted-foreground">{wait ? "This usually takes less than a minute." : `Because of the law in ${now.place ?? "your state"}, we have to check that you're 18 or older. You do it once, with a driver's license, state ID or passport and a selfie.`}</p>
        {!wait && <p className="mt-3 text-sm text-muted-foreground">Stripe does the check. Wontchange never gets your ID or selfie. We only keep that you passed, then ask Stripe to erase the rest.</p>}
        {now.why && !wait && <p role="alert" className="mt-3 text-sm">{now.why}</p>}
        {failure && <p role="alert" className="mt-3 text-sm">{failure.message}</p>}
        {!wait && <button type="button" disabled={start.isPending} onClick={() => start.mutate()} className="mt-5 w-full rounded-full bg-primary py-3.5 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50">{start.isPending ? "OPENING…" : "CHECK MY ID"}</button>}
        <button type="button" disabled={state.isFetching} onClick={() => void state.refetch()} className="mt-3 w-full rounded-full border border-border py-3 text-xs font-bold tracking-wider disabled:opacity-50">I ALREADY DID IT</button>
        <p className="mt-5 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <a href="/privacy" className="underline">Privacy</a>
          <a href="mailto:wewontchange@yahoo.com?subject=ID%20check" className="underline">Get help or delete my account</a>
          <button type="button" className="underline" onClick={() => void supabase.auth.signOut()}>Sign out</button>
        </p>
      </div>
    </div>
  );
}

/** One line for staff in the Safety Center. */
export function IdCheckStatus() {
  const read = useServerFn(idCheckStatus), s = useQuery({ queryKey: ["id-check-status"], queryFn: () => read(), retry: false }).data;
  if (!s) return null;
  return <p className="mt-3 text-xs text-muted-foreground">ID checks in {s.states.join(", ")}: <strong>{s.on ? (s.test ? "on, in test mode" : "on") : "off until the Stripe Identity key is added"}</strong>. The app sees you in: {s.here ?? "no US state it can tell"}.</p>;
}
