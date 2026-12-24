import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/** Dozens of parts of a page ask who is signed in at the same time, so they share one answer for a minute. */
const SHARE_MS = 60_000;
let asked: { at: number; answer: Promise<User | null> } | null = null;
function whoAmI() {
  if (asked && Date.now() - asked.at < SHARE_MS) return asked.answer;
  const mine = { at: Date.now(), answer: Promise.resolve<User | null>(null) };
  const forget = () => { if (asked === mine) asked = null; };
  mine.answer = supabase.auth.getUser().then(({ data, error }) => {
    if (error) forget();
    // A bad connection isn't the same as being signed out. Being taken for signed out hangs up a live.
    if (error && (error.name === "AuthRetryableFetchError" || error.status === 429 || (error.status ?? 0) >= 500)) throw error;
    return data.user;
  }, (error: unknown) => { forget(); throw error; });
  asked = mine;
  return mine.answer;
}

/** Signed-in user for UI display only; access is enforced by database policies. */
export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let changed = false;
    whoAmI().then((me) => {
      // Signing in or out while the question was open is newer than its answer.
      if (!changed) setUser(me);
      setReady(true);
    }, () => undefined);
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "INITIAL_SESSION") { asked = null; changed = true; }
      const next = session?.user ?? null;
      // Coming back to the app says "signed in" again. The same person doesn't need everything drawn again.
      setUser((now) => (now && now.id === next?.id && event !== "USER_UPDATED" ? now : next));
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { user, ready };
}
