import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { closeCall, useCallDock } from "@/lib/call-dock";
import type { Ringing } from "@/lib/calls";
import { useSoftLinks } from "@/lib/soft-links";
import { useUser } from "@/lib/session";

const CallRoom = lazy(() => import("@/components/CallRoom").then((m) => ({ default: m.CallRoom })));
const IncomingCall = lazy(() => import("@/components/CallRoom").then((m) => ({ default: m.IncomingCall })));

/** Who is ringing you. The database says so right away, and coming back to the app asks again. */
function useRinging(userId: string | null, onCall: boolean) {
  const [ringing, setRinging] = useState<Ringing | null>(null);
  const check = useCallback(async () => {
    try {
      const r = await supabase.rpc("wc87_ringing" as never);
      if (!r.error) setRinging((now) => { const next = (r.data as Ringing | null) ?? null; return now?.id === next?.id ? now : next; });
    } catch { /* No connection. The next check tries again. */ }
  }, []);
  useEffect(() => {
    setRinging(null);
    if (!userId || onCall) return;
    void check();
    const back = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", back);
    const channel = typeof supabase.channel === "function" ? supabase.channel(`calls-${userId}`).on("postgres_changes", { event: "*", schema: "public", table: "wc87_calls", filter: `callee_id=eq.${userId}` }, () => void check()).subscribe() : null;
    return () => { document.removeEventListener("visibilitychange", back); if (channel) void supabase.removeChannel(channel); };
  }, [userId, onCall, check]);
  // While it rings, keep asking, so it stops when they give up or you answer on another phone.
  const id = ringing?.id;
  useEffect(() => {
    if (!id) return;
    const timer = setInterval(() => void check(), 3000);
    return () => clearInterval(timer);
  }, [id, check]);
  return { ringing, clear: useCallback(() => setRinging(null), []) };
}

/** Rings on every page, and keeps your call going on every page. */
export function CallDock() {
  const { user, ready } = useUser();
  const call = useCallDock();
  const { ringing, clear } = useRinging(user?.id ?? null, !!call);
  useSoftLinks(!!call);
  const id = call?.id, signedOut = ready && !user;
  useEffect(() => { if (signedOut && id) closeCall(id); }, [signedOut, id]);
  if (!user) return null;
  return (
    <Suspense fallback={null}>
      {call ? <CallRoom key={call.id} call={call} /> : ringing ? <IncomingCall key={ringing.id} ringing={ringing} onDone={clear} /> : null}
    </Suspense>
  );
}
