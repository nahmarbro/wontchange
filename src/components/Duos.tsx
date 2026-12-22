import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { smallButton } from "@/components/ProfileMinds";
import { supabase } from "@/integrations/supabase/client";
import { askDuo, endDuo, getDuo, getDuoRequests, replyDuo } from "@/lib/duos.functions";

export const duoOfQuery = (userId: string) => ({ queryKey: ["duo-of", userId], queryFn: () => getDuo({ data: { userId } }), staleTime: 60_000, retry: false }) as const;
const showError = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

export function useDuoRefresh() {
  const qc = useQueryClient();
  return () => { for (const key of ["duo-of", "duo-requests", "duo"]) void qc.invalidateQueries({ queryKey: [key] }); };
}

/** "DUO WITH @NAME" on a profile, linking to the page they share. */
export function DuoBadge({ userId }: { userId: string }) {
  const duo = useQuery(duoOfQuery(userId)).data;
  const other = duo?.members.find((m) => m.id !== userId);
  if (!duo || !other) return null;
  return <Link to="/duo/$id" params={{ id: duo.id }} className="max-w-full truncate rounded-full border border-primary px-2.5 py-1 text-[10px] font-bold tracking-wider">DUO WITH @{other.username.toUpperCase()}</Link>;
}

/** Requests waiting on you, and the one you sent. */
export function DuoRequests({ userId }: { userId: string }) {
  const requests = useQuery({ queryKey: ["duo-requests", userId], queryFn: () => getDuoRequests(), staleTime: 60_000, retry: false });
  const refresh = useDuoRefresh();
  const reply = useMutation({ mutationFn: (v: { id: string; yes: boolean }) => replyDuo({ data: v }), onSuccess: (_r, v) => { toast.success(v.yes ? "You're a duo." : "Request declined."); refresh(); }, onError: showError });
  const cancel = useMutation({ mutationFn: (id: string) => endDuo({ data: { id } }), onSuccess: () => { toast.success("Request taken back."); refresh(); }, onError: showError });
  const busy = reply.isPending || cancel.isPending;
  if (!requests.data?.length) return null;
  return (
    <ul aria-label="Duo requests" className="mt-4 grid max-w-md gap-2">
      {requests.data.map((r) => (
        <li key={r.id} className="rounded-xl border border-border bg-background/70 p-4 text-sm">
          <p className="break-words">{r.mine ? <>Waiting for <strong>@{r.username}</strong> to join your duo, “{r.name}”.</> : <><strong>@{r.username}</strong> wants to be a duo called “{r.name}”. Your looks, songs and posts would share one page.</>}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.mine ? <button type="button" disabled={busy} onClick={() => cancel.mutate(r.id)} className={smallButton}>TAKE IT BACK</button> : <>
              <button type="button" disabled={busy} onClick={() => reply.mutate({ id: r.id, yes: true })} className={`${smallButton} bg-primary text-primary-foreground`}>YES</button>
              <button type="button" disabled={busy} onClick={() => reply.mutate({ id: r.id, yes: false })} className={smallButton}>NO THANKS</button>
            </>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Pick a mutual friend and a name. Shown on your own profile when you aren't in a duo. */
export function StartDuo({ userId }: { userId: string }) {
  const duo = useQuery(duoOfQuery(userId));
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [friend, setFriend] = useState<{ id: string; username: string } | null>(null);
  const [name, setName] = useState("");
  const refresh = useDuoRefresh();
  const friends = useQuery({
    queryKey: ["duo-friends", search], enabled: open && !friend, staleTime: 30_000, retry: false,
    queryFn: async () => {
      const r = await supabase.rpc("wc61_search_people", { p_query: search.trim(), p_group: true });
      if (r.error) throw new Error("Couldn't load your friends.");
      return (r.data ?? []) as { id: string; username: string }[];
    },
  });
  const ask = useMutation({
    mutationFn: () => askDuo({ data: { friendId: friend!.id, name: name.trim() } }),
    onSuccess: () => { toast.success("Request sent."); setOpen(false); setFriend(null); setName(""); refresh(); },
    onError: showError,
  });
  if (!duo.isSuccess || duo.data) return null;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-2 rounded-full border border-border px-3 py-1 text-xs font-medium">Start a duo</button>;
  return (
    <form className="mt-2 grid max-w-sm gap-2 rounded-xl border border-border bg-background/70 p-4 text-sm" onSubmit={(e) => { e.preventDefault(); if (friend && name.trim()) ask.mutate(); }}>
      {!friend ? (
        <>
          <input aria-label="Find a friend" autoFocus maxLength={24} placeholder="Find a friend" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-md border border-border bg-background p-2.5 text-base" />
          <ul className="grid max-h-44 overflow-y-auto">
            {(friends.data ?? []).map((f) => <li key={f.id}><button type="button" onClick={() => setFriend(f)} className="w-full truncate rounded-md px-2 py-2.5 text-left hover:bg-card">@{f.username}</button></li>)}
          </ul>
          {friends.data?.length === 0 && <p className="text-muted-foreground">Nobody found. You both have to follow each other.</p>}
          {friends.error && <p role="alert">{friends.error.message}</p>}
        </>
      ) : (
        <>
          <p>You and <strong>@{friend.username}</strong> <button type="button" className="underline" onClick={() => setFriend(null)}>Change</button></p>
          <input aria-label="Duo name" autoFocus maxLength={30} placeholder="Name your duo" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-border bg-background p-2.5 text-base" />
        </>
      )}
      <div className="flex gap-2">
        {friend && <button type="submit" disabled={ask.isPending || !name.trim()} className={`${smallButton} bg-primary text-primary-foreground`}>{ask.isPending ? "CHECKING…" : "ASK THEM"}</button>}
        <button type="button" disabled={ask.isPending} onClick={() => { setOpen(false); setFriend(null); }} className={smallButton}>CANCEL</button>
      </div>
    </form>
  );
}
