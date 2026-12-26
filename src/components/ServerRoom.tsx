import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowUp, ChevronLeft, ImagePlus, LayoutGrid, MoreHorizontal, Plus, Settings, Users, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { small } from "@/components/ServerChat";
import { AddPart, PART_ICON, PartView, ServerHome } from "@/components/ServerParts";
import { coversQuery, line, problem, ServerForm, serverRpc, solid } from "@/components/Servers";
import { shrink, upload } from "@/components/useTogether";
import type { Channel, Server, ServerAct, ServerMember } from "@/lib/servers";
import { setServerCover } from "@/lib/servers.functions";

const ROLE = { head: "Runs it", mod: "Mod", member: "" } as const;
export function MemberRow({ p, server, userId, onAct, busy }: { p: ServerMember; server: Server; userId: string; onAct: (user: string, act: ServerAct) => void; busy: boolean }) {
  const [open, setOpen] = useState(false), [sure, setSure] = useState<"kick" | "ban" | null>(null);
  const can = p.id !== userId && server.rank >= 2 && server.rank > p.rank;
  const go = (act: ServerAct) => { onAct(p.id, act); setOpen(false); setSure(null); };
  return (
    <li className="py-2">
      <div className="flex items-center gap-3">
        <Link to="/u/$username" params={{ username: p.username }} className="flex min-w-0 flex-1 items-center gap-3"><ProfileAvatar src={p.avatar_url} name={p.name} className="size-10" /><span className="min-w-0"><span className="block truncate font-bold">{p.name}</span><span className="block truncate text-sm text-muted-foreground">@{p.username}{ROLE[p.role] && `, ${ROLE[p.role].toLowerCase()}`}{p.muted && ", muted"}</span></span></Link>
        {can && <button type="button" aria-label={`Manage @${p.username}`} aria-expanded={open} onClick={() => { setOpen((v) => !v); setSure(null); }} className="grid size-11 place-items-center rounded-full"><MoreHorizontal aria-hidden className="size-5" /></button>}
      </div>
      {open && can && <div className="mt-2 flex flex-wrap gap-2">
        {sure ? <>
          <p className="w-full text-sm">{sure === "ban" ? `Ban @${p.username}? They can't come back, and what they said today goes away.` : `Kick @${p.username}? They can join again.`}{p.role === "head" && " You'll run this server instead of them."}</p>
          <button type="button" disabled={busy} onClick={() => go(sure)} className={`${small} bg-[#c8102e] text-white`}>{sure === "ban" ? "Ban" : "Kick"}</button><button type="button" onClick={() => setSure(null)} className={`${small} border border-border`}>Cancel</button>
        </> : <>
          <button type="button" disabled={busy} onClick={() => go(p.muted ? "unmute" : "mute")} className={`${small} border border-border`}>{p.muted ? "Unmute" : "Mute for an hour"}</button>
          {server.rank >= 3 && p.role !== "head" && <button type="button" disabled={busy} onClick={() => go(p.role === "mod" ? "unmod" : "mod")} className={`${small} border border-border`}>{p.role === "mod" ? "Take mod away" : "Make mod"}</button>}
          <button type="button" onClick={() => setSure("kick")} className={`${small} border border-border`}>Kick</button>
          <button type="button" onClick={() => setSure("ban")} className={`${small} border border-border`}>Ban</button>
        </>}
      </div>}
    </li>
  );
}

/** The picture across the top of a server. */
function CoverPicker({ server, cover, userId }: { server: Server; cover: string | undefined; userId: string }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async (file: File | null) => setServerCover({ data: { server: server.id, photo: file ? await upload(userId, await shrink(file, 1600)) : null } }),
    onSuccess: (_r, file) => { toast.success(file ? "Your cover is up." : "Cover taken down."); void qc.invalidateQueries({ queryKey: ["server-covers"] }); }, onError: problem,
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className={`${solid} flex cursor-pointer items-center gap-2 focus-within:ring-2 ${save.isPending ? "opacity-50" : ""}`}><ImagePlus aria-hidden className="size-4" />{save.isPending ? "Checking…" : cover ? "Change cover" : "Add a cover"}<input type="file" accept="image/*" aria-label="Server cover" className="sr-only" disabled={save.isPending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) save.mutate(f); }} /></label>
      {cover && <button type="button" disabled={save.isPending} onClick={() => save.mutate(null)} className={line}>Take it off</button>}
    </div>
  );
}

function PartRow({ c, first, only, runs, onChanged }: { c: Channel; first: boolean; only: boolean; runs: boolean; onChanged: () => void }) {
  const [sure, setSure] = useState(false), Icon = PART_ICON[c.kind];
  const up = useMutation({ mutationFn: () => serverRpc("wc104_up", { p_channel: c.id }), onSuccess: onChanged, onError: problem });
  const drop = useMutation({ mutationFn: () => serverRpc("wc104_drop", { p_channel: c.id }), onSuccess: onChanged, onError: problem });
  return (
    <li className="flex flex-wrap items-center gap-2 py-1.5">
      <Icon aria-hidden className="size-4 shrink-0" /><span className="min-w-0 flex-1 truncate font-bold">{c.name}</span>
      {sure ? <><button type="button" disabled={drop.isPending} onClick={() => drop.mutate()} className={`${small} bg-[#c8102e] text-white`}>Take down</button><button type="button" onClick={() => setSure(false)} className={`${small} border border-border`}>Cancel</button><p className="w-full text-sm text-muted-foreground">Everything in it goes away for everybody.</p></> : <>
        {runs && !first && <button type="button" aria-label={`Move ${c.name} up`} disabled={up.isPending} onClick={() => up.mutate()} className="grid size-10 place-items-center rounded-full border border-border"><ArrowUp aria-hidden className="size-4" /></button>}
        {!only && <button type="button" aria-label={`Take down ${c.name}`} onClick={() => setSure(true)} className="grid size-10 place-items-center rounded-full border border-border"><X aria-hidden className="size-4" /></button>}
      </>}
    </li>
  );
}

function Manage({ server, cover, userId, onChanged }: { server: Server; cover: string | undefined; userId: string; onChanged: () => void }) {
  const navigate = useNavigate();
  const [closing, setClosing] = useState(false);
  const allow = useMutation({ mutationFn: (on: boolean) => serverRpc("wc104_let", { p_server: server.id, p_on: on }), onSuccess: onChanged, onError: problem });
  const close = useMutation({ mutationFn: () => serverRpc("wc91_close", { p_server: server.id }), onSuccess: () => { toast.success("Server closed."); onChanged(); void navigate({ to: "/servers" }); }, onError: problem });
  return (
    <div className="grid gap-8">
      <div className="grid gap-3"><h3 className="font-display text-lg font-extrabold">Cover</h3><CoverPicker server={server} cover={cover} userId={userId} /></div>
      <div>
        <h3 className="font-display text-lg font-extrabold">Parts</h3>
        <ul className="mt-2">{server.channels.map((c, i) => <PartRow key={c.id} c={c} first={i === 0} only={server.channels.length < 2} runs onChanged={onChanged} />)}</ul>
        <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-bold"><input type="checkbox" checked={!!server.members_add} disabled={allow.isPending} onChange={(e) => allow.mutate(e.target.checked)} className="size-5" style={{ accentColor: server.color }} />Members can add parts too</label>
      </div>
      <ServerForm staff start={server} onDone={onChanged} />
      {server.rank >= 4 && <div>{closing ? <div className="flex flex-wrap items-center gap-2"><p className="w-full text-sm">Close {server.name} for everybody? What people said is kept, but nobody can see it.</p><button type="button" disabled={close.isPending} onClick={() => close.mutate()} className={`${small} bg-[#c8102e] text-white`}>Close it</button><button type="button" onClick={() => setClosing(false)} className={`${small} border border-border`}>Cancel</button></div> : <button type="button" onClick={() => setClosing(true)} className="min-h-11 text-sm text-muted-foreground underline">Close this server</button>}</div>}
    </div>
  );
}

export function ServerRoom({ slug, userId }: { slug: string; userId: string }) {
  const qc = useQueryClient();
  const room = useQuery({ queryKey: ["server", userId, slug], queryFn: () => serverRpc<Server | null>("wc91_open", { p_slug: slug }), staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  const [at, setAt] = useState<string | null>(null);
  const [panel, setPanel] = useState<"people" | "manage" | "add" | null>(null);
  const covers = useQuery(coversQuery(userId)), [broken, setBroken] = useState<string | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["server", userId, slug] }); void qc.invalidateQueries({ queryKey: ["servers"] }); };
  const join = useMutation({ mutationFn: (on: boolean) => serverRpc("wc91_join", { p_server: room.data!.id, p_on: on }), onSuccess: refresh, onError: problem });
  const act = useMutation({ mutationFn: (v: { user: string; act: ServerAct }) => serverRpc("wc91_act", { p_server: room.data!.id, p_user: v.user, p_act: v.act }), onSuccess: () => { refresh(); void qc.invalidateQueries({ queryKey: ["server-messages"] }); }, onError: problem });
  const s = room.data;
  if (room.isPending) return <main className="mx-auto max-w-3xl px-4 py-8"><div role="status" aria-label="Loading server" className="wc-tg-wait h-56 rounded-3xl bg-card" /></main>;
  if (!s) return <main className="mx-auto max-w-xl px-5 py-20 text-center"><h1 className="font-display text-3xl font-extrabold">{room.isError ? "This server didn't load" : "This server isn't here"}</h1><Link to="/servers" className="mt-6 inline-block underline">See all servers</Link></main>;
  // No part picked, or one that was just taken down: the front of the server.
  const channel = s.channels.find((c) => c.id === at);
  const cover = covers.data?.[s.id], art = cover && cover !== broken ? cover : null;
  const go = (id: string | null) => { setAt(id); setPanel(null); };
  const ring = art ? "border-white/70 bg-black/30 backdrop-blur-sm" : "border-black";
  const yours = s.rank < 3 ? s.channels.filter((c) => c.mine) : [];
  return (
    <main className="mx-auto max-w-3xl px-4 pt-4">
      <Link to="/servers" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold"><ChevronLeft aria-hidden className="size-4" />Servers</Link>
      <header className={`relative isolate mt-1 flex flex-col justify-end overflow-hidden rounded-3xl p-5 sm:p-7 ${art ? "text-white" : "text-black"} ${channel ? "min-h-36" : art ? "min-h-72 sm:min-h-96" : "min-h-52"}`} style={{ background: s.color }}>
        {art && <><img src={art} alt="" onError={() => setBroken(art)} className="absolute inset-0 -z-10 size-full object-cover" /><span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-black/5" /></>}
        <h1 className="break-words font-display text-4xl font-extrabold leading-none sm:text-6xl">{s.name}</h1>
        {s.about && !channel && <p className="mt-3 max-w-lg text-base font-medium">{s.about}</p>}
        <div className={`${channel ? "mt-3" : "mt-5"} flex flex-wrap items-center gap-2`}>
          {!s.joined && <button type="button" disabled={join.isPending} onClick={() => join.mutate(true)} className={`min-h-11 rounded-full px-6 text-sm font-bold transition-transform active:scale-95 ${art ? "text-black" : "bg-black text-white"}`} style={art ? { background: s.color } : undefined}>Join</button>}
          <button type="button" aria-pressed={panel === "people"} onClick={() => setPanel(panel === "people" ? null : "people")} className={`flex min-h-11 items-center gap-2 rounded-full border-2 px-3 text-sm font-bold ${ring}`}>{s.people.length > 0 ? <span aria-hidden className="flex -space-x-2">{s.people.slice(0, 4).map((p) => <ProfileAvatar key={p.id} src={p.avatar_url} name={p.name} className="size-6" />)}</span> : <Users aria-hidden className="size-4" />}{s.members}<span className="sr-only"> members</span></button>
          {s.rank >= 3 && <button type="button" aria-label="Server settings" aria-pressed={panel === "manage"} onClick={() => setPanel(panel === "manage" ? null : "manage")} className={`grid size-11 place-items-center rounded-full border-2 ${ring}`}><Settings aria-hidden className="size-4" /></button>}
          {s.rank >= 3 && !cover && covers.isSuccess && panel !== "manage" && <button type="button" onClick={() => setPanel("manage")} className="flex min-h-11 items-center gap-2 rounded-full border-2 border-black px-4 text-sm font-bold"><ImagePlus aria-hidden className="size-4" />Add a cover</button>}
        </div>
      </header>
      {panel === "people" && <section aria-label="Members" className="mt-4 rounded-3xl border border-border bg-card p-5">
        {s.rules && <><h2 className="font-display text-lg font-extrabold">Rules</h2><p className="mb-5 mt-1 whitespace-pre-wrap break-words text-muted-foreground">{s.rules}</p></>}
        <h2 className="font-display text-lg font-extrabold">Members</h2>
        <ul className="mt-1">{s.people.map((p) => <MemberRow key={p.id} p={p} server={s} userId={userId} busy={act.isPending} onAct={(user, what) => act.mutate({ user, act: what })} />)}</ul>
        {!!s.banned?.length && <><h2 className="mt-5 font-display text-lg font-extrabold">Banned</h2><ul>{s.banned.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">@{p.username}</span><button type="button" aria-label={`Unban @${p.username}`} disabled={act.isPending} onClick={() => act.mutate({ user: p.id, act: "unban" })} className={`${small} border border-border`}>Unban</button></li>)}</ul></>}
        {s.joined && <button type="button" disabled={join.isPending} onClick={() => join.mutate(false)} className="mt-4 min-h-11 text-sm text-muted-foreground underline">Leave this server</button>}
      </section>}
      {panel === "manage" && s.rank >= 3 && <section aria-label="Server settings" className="mt-4 rounded-3xl border border-border bg-card p-5"><Manage key={s.id} server={s} cover={cover} userId={userId} onChanged={refresh} /></section>}
      {panel === "add" && yours.length > 0 && <section aria-label="Yours" className="mt-4 rounded-3xl border border-border bg-card p-5"><h2 className="font-display text-lg font-extrabold">Parts you added</h2><ul className="mt-1">{yours.map((c) => <PartRow key={c.id} c={c} first only={s.channels.length < 2} runs={false} onChanged={refresh} />)}</ul></section>}
      {panel === "add" && s.can_add && <AddPart server={s} onClose={() => setPanel(null)} onDone={() => { setPanel(null); refresh(); }} />}
      <nav aria-label="Parts" className="wc-feed-row sticky top-0 z-10 -mx-4 mt-3 flex gap-2 overflow-x-auto bg-background px-4 py-2">
        <button type="button" aria-label="Front" aria-current={channel ? undefined : "page"} onClick={() => go(null)} className={`grid size-11 shrink-0 place-items-center rounded-full ${channel ? "border border-border" : "text-black"}`} style={channel ? undefined : { background: s.color }}><LayoutGrid aria-hidden className="size-4" /></button>
        {s.channels.map((c) => { const Icon = PART_ICON[c.kind], on = c.id === channel?.id; return <button key={c.id} type="button" aria-current={on ? "page" : undefined} onClick={() => go(c.id)} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold ${on ? "text-black" : "border border-border"}`} style={on ? { background: s.color } : undefined}><Icon aria-hidden className="size-4" />{c.name}</button>; })}
        {s.can_add && <button type="button" aria-label="Add a part" aria-pressed={panel === "add"} onClick={() => setPanel(panel === "add" ? null : "add")} className="grid size-11 shrink-0 place-items-center rounded-full border border-dashed border-foreground/50"><Plus aria-hidden className="size-4" /></button>}
      </nav>
      {channel ? <PartView key={channel.id} channel={channel} server={s} userId={userId} /> : <ServerHome server={s} userId={userId} onOpen={go} onAdd={() => setPanel("add")} />}
    </main>
  );
}
