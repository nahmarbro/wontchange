import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { line, problem, serverRpc, solid } from "@/components/Servers";
import { parseMusicLink } from "@/lib/music-links";
import { EVENT_KIND, started, type ServerEvent } from "@/lib/server-events";
import { planServerEvent } from "@/lib/server-events.functions";
import type { Server } from "@/lib/servers";

const day = (at: string) => { const d = new Date(at); return { top: d.toLocaleDateString("en-US", { month: "short" }), number: d.getDate() }; };
const when = (at: string) => new Date(at).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });
const field = "w-full rounded-2xl border border-border bg-background px-4 py-3 text-base focus-visible:border-foreground focus-visible:outline-hidden";

function Row({ e, server, busy, onJoin, onCancel }: { e: ServerEvent; server: Server; busy: boolean; onJoin: (on: boolean) => void; onCancel: () => void }) {
  const [sure, setSure] = useState(false);
  const on = started(e), d = day(e.starts_at), song = e.song ? parseMusicLink(e.song) : null;
  return (
    <li className="flex gap-4 py-4">
      <p className="grid size-16 shrink-0 content-center rounded-2xl text-center text-black" style={{ background: server.color }}>{on ? <span className="font-display text-lg font-extrabold leading-none">Now</span> : <><span className="text-xs font-bold leading-none">{d.top}</span><span className="font-display text-3xl font-extrabold leading-none">{d.number}</span></>}</p>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-base font-bold leading-snug">{e.title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">{EVENT_KIND[e.kind]} with @{e.host.username}. {on ? "Started" : ""} <time dateTime={e.starts_at}>{when(e.starts_at)}</time></p>
        {song && <div className="mt-2 max-w-md"><MusicLinkChip link={song} /></div>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {on ? (e.kind === "live" && <Link to="/live" className={`${solid} inline-flex items-center`}>Go to lives</Link>)
            : !e.mine && server.joined && <button type="button" aria-pressed={e.joined} disabled={busy} onClick={() => onJoin(!e.joined)} className={e.joined ? line : solid}>{e.joined ? "Reminder on" : "Remind me"}</button>}
          {!on && e.going > 0 && <span className="text-sm text-muted-foreground">{e.going} {e.going === 1 ? "person" : "people"} coming</span>}
          {e.can_cancel && (sure
            ? <><button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-full bg-[#c8102e] px-4 text-sm font-bold text-white">Cancel event</button><button type="button" onClick={() => setSure(false)} className="min-h-11 text-sm underline">Keep it</button></>
            : <button type="button" aria-label={`Cancel ${e.title}`} onClick={() => setSure(true)} className="min-h-11 text-sm text-muted-foreground underline">Cancel</button>)}
        </div>
      </div>
    </li>
  );
}

/** Lives and listening parties planned in a server. Nothing shows when there's nothing planned and you can't plan one. */
export function ServerEvents({ server, userId }: { server: Server; userId: string }) {
  const qc = useQueryClient(), key = ["server-events", userId, server.id];
  const events = useQuery({ queryKey: key, queryFn: () => serverRpc<ServerEvent[]>("wc95_events_list", { p_server: server.id }), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", kind: "party" as ServerEvent["kind"], song: "", at: "" });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });
  const act = useMutation({ mutationFn: (v: { name: "wc95_event_join" | "wc95_event_cancel"; args: Record<string, unknown> }) => serverRpc(v.name, v.args), onSuccess: refresh, onError: problem });
  const plan = useMutation({
    mutationFn: () => planServerEvent({ data: { server: server.id, title: f.title.trim(), kind: f.kind, song: f.kind === "party" ? f.song.trim() : "", at: new Date(f.at).toISOString() } }),
    onSuccess: () => { toast.success("It's planned."); setF({ title: "", kind: "party", song: "", at: "" }); setOpen(false); refresh(); }, onError: problem,
  });
  const can = server.joined && server.rank >= 2, list = events.data ?? [];
  if (!list.length && !can) return null;
  return (
    <section aria-label="Events" className="mt-4 rounded-3xl border border-border bg-card px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-extrabold">Coming up</h2>
        {can && !open && <button type="button" onClick={() => setOpen(true)} className={line}>Plan one</button>}
      </div>
      {list.length > 0 && <ul className="divide-y divide-border">{list.map((e) => <Row key={e.id} e={e} server={server} busy={act.isPending} onJoin={(on) => act.mutate({ name: "wc95_event_join", args: { p_event: e.id, p_on: on } })} onCancel={() => act.mutate({ name: "wc95_event_cancel", args: { p_event: e.id } })} />)}</ul>}
      {!list.length && !open && <p className="mt-1 text-sm text-muted-foreground">Nothing planned. Get everybody together for a live or an album.</p>}
      {open && (
        <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); if (f.title.trim() && f.at && !plan.isPending) plan.mutate(); }}>
          <div role="group" aria-label="What kind" className="flex gap-2">{(["party", "live"] as const).map((k) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })} className={f.kind === k ? solid : line}>{EVENT_KIND[k]}</button>)}</div>
          <input aria-label="Event title" maxLength={60} value={f.title} placeholder={f.kind === "party" ? "First listen to a new album" : "Rating your fits live"} onChange={(e) => setF({ ...f, title: e.target.value })} className={field} />
          <label className="grid gap-1 text-sm">When<input type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} className={field} /></label>
          {f.kind === "party" && <input aria-label="Song link" inputMode="url" maxLength={300} value={f.song} placeholder="Spotify or SoundCloud link, if you have it" onChange={(e) => setF({ ...f, song: e.target.value })} className={field} />}
          <p className="text-sm text-muted-foreground">{f.kind === "party" ? "Everybody with a reminder gets told when it starts. Play it together and talk in the channels." : "Everybody with a reminder gets told when it starts. You still have to go live yourself."}</p>
          <div className="flex gap-2"><button type="submit" disabled={!f.title.trim() || !f.at || plan.isPending} className={solid}>{plan.isPending ? "Checking…" : "Plan it"}</button><button type="button" onClick={() => setOpen(false)} className={line}>Not now</button></div>
        </form>
      )}
    </section>
  );
}
