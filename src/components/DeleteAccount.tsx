import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { deleteMyAccount } from "@/lib/delete-account.functions";

/** Deletes your account on the spot. */
export function DeleteAccount() {
  const [typed, setTyped] = useState("");
  const sure = typed.trim().toUpperCase() === "DELETE";
  const erase = useMutation({
    mutationFn: async () => {
      const result = await deleteMyAccount({ data: { confirm: "DELETE" } });
      if (!result.ok) throw new Error(result.message);
      // The account is already gone, so only this phone needs to forget it.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    },
    onSuccess: () => window.location.replace("/auth"),
  });
  return (
    <form aria-label="Delete account" className="grid gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (sure && !erase.isPending) erase.mutate(); }}>
      <h2 className="font-display text-lg font-bold tracking-wider">DELETE ACCOUNT</h2>
      <p className="text-muted-foreground">This deletes your account right away: your profile, posts, photos, videos, songs, comments and messages. It can't be undone.</p>
      <label className="grid gap-1">Type DELETE to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" className="w-full rounded-xl border border-border bg-card px-4 py-3 text-base" /></label>
      {erase.isError && <p role="alert">{erase.error.message}</p>}
      <button type="submit" disabled={!sure || erase.isPending || erase.isSuccess} className="min-h-12 rounded-full bg-destructive px-5 text-xs font-bold tracking-wider text-white disabled:opacity-40">{erase.isPending || erase.isSuccess ? "DELETING…" : "DELETE MY ACCOUNT"}</button>
    </form>
  );
}
