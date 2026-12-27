import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { DeleteAccount } from "@/components/DeleteAccount";
import { supabase } from "@/integrations/supabase/client";
import { AI_OK, AI_WHAT, AI_WHO, saidYes } from "@/lib/ai-consent";
import { useUser } from "@/lib/session";

const OPEN = ["/privacy", "/safety", "/reset-password"];

/** Asks members once before anything of theirs goes to an outside AI. The age and ID screens sit on top of it. */
export function AiConsent() {
  const { user } = useUser();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [no, setNo] = useState(false), [done, setDone] = useState<string | null>(null);
  const yes = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ data: { [AI_OK]: new Date().toISOString() } });
      if (error) throw new Error("That didn't save. Try again.");
    },
    onSuccess: () => setDone(user?.id ?? null),
  });
  if (!user || saidYes(user) || done === user.id || OPEN.includes(path)) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ai-title" className="fixed inset-0 z-[2147482000] overflow-y-auto bg-background p-4">
      <div className="grid min-h-full place-items-center">
        <div className="w-full max-w-md rounded-3xl border border-border p-6 sm:p-8">
          <h1 id="ai-title" className="font-display text-4xl font-extrabold tracking-tight">{no ? "THAT'S OKAY." : "AI SAFETY CHECKS."}</h1>
          {no ? <>
            <p className="mt-4 text-sm text-muted-foreground">Wontchange can't run without its safety checks, so you'd need to sign out or delete your account.</p>
            <button type="button" onClick={() => setNo(false)} className="mt-5 w-full rounded-full bg-primary py-3.5 text-xs font-bold tracking-wider text-primary-foreground">GO BACK</button>
            <button type="button" onClick={() => void supabase.auth.signOut()} className="mt-3 w-full rounded-full border border-border py-3 text-xs font-bold tracking-wider">SIGN OUT</button>
            <div className="mt-8 border-t border-border pt-6"><DeleteAccount /></div>
          </> : <>
            <p className="mt-4 text-sm text-muted-foreground">To keep people safe, Wontchange sends some things to outside AI services run by {AI_WHO}. They check for things that break our rules.</p>
            <p className="mt-3 text-sm text-muted-foreground">That covers {AI_WHAT}. Your calls, voice messages and the words in your private messages aren't sent.</p>
            <p className="mt-3 text-sm font-bold">Is it okay to share those with them?</p>
            {yes.isError && <p role="alert" className="mt-3 text-sm">{yes.error.message}</p>}
            <button type="button" disabled={yes.isPending} onClick={() => yes.mutate()} className="mt-5 w-full rounded-full bg-primary py-3.5 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-50">{yes.isPending ? "SAVING…" : "YES, THAT'S OKAY"}</button>
            <button type="button" disabled={yes.isPending} onClick={() => setNo(true)} className="mt-3 w-full rounded-full border border-border py-3 text-xs font-bold tracking-wider">NO</button>
            <p className="mt-5 text-xs text-muted-foreground"><a href="/privacy" className="underline">Read the privacy page</a></p>
          </>}
        </div>
      </div>
    </div>
  );
}
