import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export type Application = { id: string; user_id: string; username: string; standing: string; reason: string; link: string; at: string };
const STANDING: Record<string, string> = { creator: "Content creator", artist: "Music or art", model: "Model or stylist", brand: "Brand or shop", community: "Active on Wontchange", other: "Something else" };
const btn = "min-h-11 rounded-full border border-border px-5 text-sm font-bold disabled:opacity-40";
/** The page people apply on. It's plain HTML in public/, not part of the React app. */
export const APPLY_PATH = "/verify.html";

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(name as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}
export const applicationsQuery = { queryKey: ["verify-applications"], queryFn: async () => ((await rpc("wc94_queue")) ?? []) as Application[], retry: false };

function One({ a }: { a: Application }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const answer = useMutation({
    mutationFn: (yes: boolean) => rpc("wc94_answer", { p_id: a.id, p_yes: yes, p_note: yes ? "" : note.trim() }),
    onSuccess: (_r, yes) => { toast.success(yes ? `@${a.username} is verified.` : "Turned down."); void qc.invalidateQueries(); },
    onError: (e) => { toast.error(e.message); void qc.invalidateQueries({ queryKey: applicationsQuery.queryKey }); },
  });
  return (
    <li className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <p><a href={`/u/${encodeURIComponent(a.username)}`} target="_blank" rel="noopener noreferrer" className="text-lg font-bold underline">@{a.username}</a><span className="block text-sm text-muted-foreground">{STANDING[a.standing] ?? a.standing} · {new Date(a.at).toLocaleDateString()}</span></p>
      <p className="whitespace-pre-wrap break-words">{a.reason}</p>
      {/^https?:\/\//i.test(a.link) && <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="block break-all text-sm underline">{a.link}</a>}
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label={`Note to @${a.username} if you turn them down`} placeholder="Note if you turn them down (they see it)" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-base" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={answer.isPending} onClick={() => answer.mutate(true)} className={`${btn} bg-primary text-primary-foreground`}>Verify</button>
        <button type="button" disabled={answer.isPending} onClick={() => answer.mutate(false)} className={btn}>Turn down</button>
      </div>
    </li>
  );
}

/** Staff only. The database checks that on every read and every answer. */
export function VerifyApplications() {
  const list = useQuery(applicationsQuery);
  const copy = () => { const link = window.location.origin + APPLY_PATH; navigator.clipboard.writeText(link).then(() => toast.success("Link copied."), () => toast(link)); };
  return (
    <section className="mt-6">
      <p className="text-sm text-muted-foreground">Anybody can apply without signing in, so check the profile and the link really belong to the same person.</p>
      <button type="button" onClick={copy} className={`${btn} mt-3`}>Copy application link</button>
      {list.isPending && <p className="mt-6 text-sm text-muted-foreground">Loading…</p>}
      {list.isError && <p role="alert" className="mt-6 text-sm">Applications didn't load. Try again in a bit.</p>}
      {list.data?.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No applications waiting.</p>}
      <ul className="mt-5 grid gap-4">{list.data?.map((a) => <One key={a.id} a={a} />)}</ul>
    </section>
  );
}
