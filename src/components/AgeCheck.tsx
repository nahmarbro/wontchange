import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { IdCheck } from "@/components/IdCheck";
import { ageOn, ageRpc } from "@/lib/adults";
import { useUser } from "@/lib/session";

/** These stay readable for everybody, signed in or not. */
const OPEN = ["/privacy", "/safety", "/reset-password"];
const button = "w-full rounded-full bg-primary py-3.5 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50";

/** Covers the app until a signed in member has said they're 18 or older. If the answer can't be read, it stays out of the way. */
export function AgeCheck() {
  const { user } = useUser();
  const qc = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [born, setBorn] = useState(""), [sure, setSure] = useState(false);
  const key = ["age-state", user?.id];
  const state = useQuery({ queryKey: key, queryFn: () => ageRpc("wc100_state"), enabled: !!user, staleTime: Infinity, retry: 1 });
  const answer = useMutation({ mutationFn: () => ageRpc("wc100_answer", { p_born: born }), onSuccess: (next) => qc.setQueryData(key, next) });
  if (user && state.data === "ok" && !OPEN.includes(path)) return <IdCheck userId={user.id} />;
  if (!user || (state.data !== "ask" && state.data !== "under") || OPEN.includes(path)) return null;

  const age = ageOn(born);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (age === null) return;
    // Being under 18 pauses the account, so a typo gets a second look first.
    if (age < 18 && !sure) { setSure(true); return; }
    answer.mutate();
  };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="age-title" className="fixed inset-0 z-[2147483000] grid place-items-center overflow-y-auto bg-background p-4">
      <div className="w-full max-w-md rounded-3xl border border-border p-6 sm:p-8">
        {state.data === "under" ? <>
          <h1 id="age-title" className="font-display text-4xl font-extrabold tracking-tight">COME BACK AT 18.</h1>
          <p className="mt-4 text-sm text-muted-foreground">Wontchange is only for people 18 and older, so your account is paused. If you entered the wrong date, or you want your account deleted, email <a className="underline" href="mailto:wewontchange@yahoo.com">wewontchange@yahoo.com</a>.</p>
        </> : <>
          <h1 id="age-title" className="font-display text-4xl font-extrabold tracking-tight">HOW OLD ARE YOU?</h1>
          <p className="mt-4 text-sm text-muted-foreground">Wontchange is for people 18 and older. Enter your birth date once. We only keep whether you're 18, not the date.</p>
          <form className="mt-5 space-y-3" onSubmit={submit}>
            <label className="block text-sm font-bold" htmlFor="age-born">Birth date</label>
            <input id="age-born" required type="date" value={born} onChange={(e) => { setBorn(e.target.value); setSure(false); }} className="w-full rounded-xl border border-border bg-card px-4 py-3 text-base" />
            {born && age === null && <p role="alert" className="text-sm">That date doesn't look right.</p>}
            {sure && <p role="alert" className="text-sm">That date makes you {age}. If it's right, your account will be paused. If it's wrong, change it above.</p>}
            {answer.isError && <p role="alert" className="text-sm">{answer.error.message}</p>}
            <button disabled={age === null || answer.isPending} className={button}>{answer.isPending ? "SAVING…" : sure ? "THE DATE IS RIGHT" : "CONTINUE"}</button>
          </form>
        </>}
        <p className="mt-5 flex gap-4 text-xs text-muted-foreground">
          <a href="/privacy" className="underline">Privacy</a>
          <button type="button" className="underline" onClick={() => void supabase.auth.signOut()}>Sign out</button>
        </p>
      </div>
    </div>
  );
}
