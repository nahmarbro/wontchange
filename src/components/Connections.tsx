import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { siInstagram, siSoundcloud, siSpotify } from "simple-icons";
import { toast } from "sonner";
import { connectionLabel, connectionUrl, parseHandle, SERVICE_INFO, SERVICES, type Audience, type Connection, type Service } from "@/lib/connections";
import { getConnections, saveConnection } from "@/lib/connections.functions";

const LOGOS = { spotify: siSpotify, soundcloud: siSoundcloud, instagram: siInstagram } satisfies Record<Service, { path: string }>;
/** The service's own logo. The name is always written next to it. */
const Logo = ({ service }: { service: Service }) => <svg aria-hidden data-testid={`logo-${service}`} viewBox="0 0 24 24" className="size-6 shrink-0" fill={SERVICE_INFO[service].color}><path d={LOGOS[service].path} /></svg>;

const useConnections = (ownerId: string, userId: string) => useQuery({ queryKey: ["connections", ownerId, userId], queryFn: () => getConnections({ data: { ownerId } }), staleTime: 60_000, retry: false });

/** Links under somebody's name. */
export function ConnectionsRow({ ownerId, userId }: { ownerId: string; userId: string }) {
  const list = useConnections(ownerId, userId).data;
  // The profile should never depend on this loading.
  if (!list?.length) return null;
  return (
    <ul aria-label="Connections" className="mt-3 flex flex-wrap gap-2">
      {list.map((c) => <li key={c.service}><a href={connectionUrl(c)} target="_blank" rel="noopener noreferrer nofollow" aria-label={`${SERVICE_INFO[c.service].name}${c.service === "spotify" ? "" : ` ${connectionLabel(c)}`}, opens in a new tab`} className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-card/80 px-4 text-sm font-medium">{c.service !== "spotify" && <span className="text-muted-foreground">{SERVICE_INFO[c.service].name}</span>}{connectionLabel(c)}</a></li>)}
    </ul>
  );
}

function Edit({ service, saved, userId }: { service: Service; saved: Connection | undefined; userId: string }) {
  const info = SERVICE_INFO[service], qc = useQueryClient();
  const [text, setText] = useState("");
  const [audience, setAudience] = useState<Audience>("friends");
  useEffect(() => { setText(saved ? (service === "spotify" ? connectionUrl(saved) : saved.handle) : ""); setAudience(saved?.audience ?? "friends"); }, [saved, service]);
  const save = useMutation({
    mutationFn: (link: string) => saveConnection({ data: { service, link, audience } }),
    onSuccess: (_r, link) => { toast.success(link ? `${info.name} is on your profile.` : `${info.name} is off your profile.`); if (!link) setText(""); void qc.invalidateQueries({ queryKey: ["connections", userId] }); },
    onError: (e) => { toast.error(e instanceof Error ? e.message : "Couldn't save that. Try again."); },
  });
  const handle = parseHandle(service, text), same = !!saved && handle === saved.handle && audience === saved.audience;
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (handle && !same) save.mutate(text.trim()); }}>
      <h2 className="flex items-center gap-2 font-bold"><Logo service={service} />{info.name}</h2>
      <input aria-label={`${info.name} profile`} aria-describedby={`${service}-hint`} maxLength={300} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} className="h-11 w-full rounded-md border border-border bg-background px-3 text-base" />
      <p id={`${service}-hint`} className="text-xs text-muted-foreground">{text.trim() && !handle ? `That doesn't look like a ${info.name} profile.` : info.hint}</p>
      <label className="flex flex-wrap items-center gap-2 text-sm">Who can see it<select value={audience} onChange={(e) => setAudience(e.target.value as Audience)} className="h-11 rounded-md border border-border bg-background px-3 text-base"><option value="friends">Friends only</option><option value="everyone">Everyone signed in</option></select></label>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={save.isPending || !handle || same} className="min-h-11 rounded-full bg-primary px-6 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">{save.isPending ? "SAVING…" : same ? "SAVED" : "SAVE"}</button>
        {saved && <button type="button" disabled={save.isPending} onClick={() => save.mutate("")} className="min-h-11 text-xs underline">Remove</button>}
      </div>
    </form>
  );
}
export function ConnectionsEditor({ userId }: { userId: string }) {
  const mine = useConnections(userId, userId);
  if (mine.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (mine.isError) return <p role="alert" className="text-sm">Couldn't load your connections. Try again in a bit.</p>;
  return <div className="grid grid-cols-1 gap-4"><p className="text-sm text-muted-foreground">Friends are people you follow who follow you back.</p>{SERVICES.map((s) => <Edit key={s} service={s} userId={userId} saved={mine.data.find((c) => c.service === s)} />)}</div>;
}
