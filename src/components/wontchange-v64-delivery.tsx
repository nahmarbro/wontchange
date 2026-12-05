import React, { useEffect, useRef, useState } from "react";
import type { Client } from "./wontchange-all-in-one";
import type { ButtonComponent } from "./wontchange-v6-social";

export function validateDeliveryInstructions(value: string) {
  const text = value.trim();
  if (text.length > 1000) throw new Error("Delivery instructions must be no longer than 1,000 characters.");
  return text;
}
export function DeliveryInstructions({ client, userId, Button }: { client: Client; userId: string | null; Button: ButtonComponent }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);
  const currentUser = useRef(userId);
  currentUser.current = userId;
  useEffect(() => {
    let alive = true;
    setText(""); setError(""); setSaved(false); setLoading(true);
    if (!userId) { setLoading(false); return; }
    client.from("wc64_delivery_instructions").select("instructions").eq("user_id", userId).maybeSingle().then((r: { data: { instructions: string } | null; error: { message: string } | null }) => {
      if (!alive) return;
      if (r.error) setError(r.error.message);
      else setText(r.data?.instructions ?? "");
      setLoading(false);
    });
    return () => { alive = false; };
  }, [client, userId]);
  return <section className="mt-12 border-t border-border pt-8" aria-labelledby="delivery-heading">
    <h2 id="delivery-heading" className="text-xl font-bold">DELIVERY INSTRUCTIONS</h2>
    {!userId ? <a href="/auth" className="mt-4 inline-block underline">Sign in to save delivery instructions</a> : <form className="mt-4 grid max-w-xl gap-3" onSubmit={(e) => {
      e.preventDefault();
      if (pending.current || loading) return;
      pending.current = true; setBusy(true); setError(""); setSaved(false);
      const owner = userId;
      void (async () => {
        try {
          const instructions = validateDeliveryInstructions(text);
          const result = await client.from("wc64_delivery_instructions").upsert({ user_id: owner, instructions }, { onConflict: "user_id" });
          if (result.error) throw new Error(result.error.message);
          if (currentUser.current === owner) setSaved(true);
        } catch (e) { if (currentUser.current === owner) setError(e instanceof Error ? e.message : "Unable to save instructions."); }
        finally { pending.current = false; setBusy(false); }
      })();
    }}>
      <label htmlFor="delivery-notes" className="text-sm">Drop-off notes</label>
      <textarea id="delivery-notes" className="min-h-28 w-full rounded-md border border-border bg-background p-3 text-foreground" maxLength={1000} disabled={loading || busy} value={text} placeholder="Leave at the side door, gate code, or other delivery notes" onChange={(e) => { setText(e.target.value); setSaved(false); }} />
      <div className="flex items-center justify-between gap-3"><Button type="submit" disabled={loading || busy || Boolean(error && loading)}>{busy ? "Saving…" : "Save instructions"}</Button><span className="text-xs text-muted-foreground">{text.length}/1,000</span></div>
      {saved && <p role="status" className="text-sm">Instructions saved.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>}
  </section>;
}