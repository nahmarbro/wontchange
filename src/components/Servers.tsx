import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SERVER_COLORS, type ServerCard, type ServerList } from "@/lib/servers";
import { readServerCovers, saveServer } from "@/lib/servers.functions";
import { ServerBattles } from "@/components/ServerBattles";

export const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
export async function serverRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (supabase as any).rpc(name, args);
  if (error) throw new Error(error.code === "P0001" ? error.message : "That didn't work. Try again.");
  return data as T;
}
export const serversQuery = (userId: string) => ({ queryKey: ["servers", userId], queryFn: () => serverRpc<ServerList>("wc91_list"), staleTime: 30_000, retry: false }) as const;
// Cover links last an hour, so they are refreshed before that.
export const coversQuery = (userId: string) => ({ queryKey: ["server-covers", userId], queryFn: () => readServerCovers(), staleTime: 30 * 60_000, refetchInterval: 40 * 60_000, retry: 1 }) as const;
const people = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;
export const field = "w-full rounded-2xl border border-border bg-background px-4 py-3 text-base focus-visible:border-foreground focus-visible:outline-hidden";
export const solid = "min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-transform active:scale-95 disabled:opacity-50";
export const line = "min-h-11 rounded-full border border-border px-5 text-sm font-bold transition-[border-color,transform] hover:border-foreground active:scale-95 disabled:opacity-50";

/** Everything somebody can say about a server. Staff make it right away, and everybody else sends it to staff. */
export function ServerForm({ staff, start, onDone }: { staff: boolean; start?: { id: string; name: string; about: string; rules: string; color: string }; onDone: (slug: string | null) => void }) {
  const [f, setF] = useState(start ?? { name: "", about: "", rules: "", color: SERVER_COLORS[0]! });
  const set = (key: "name" | "about" | "rules" | "color") => (value: string) => setF((all) => ({ ...all, [key]: value }));
  const save = useMutation({
    mutationFn: () => saveServer({ data: { ...(start ? { id: start.id } : {}), name: f.name, about: f.about, rules: f.rules, color: f.color } }),
    onSuccess: (r) => { toast.success(start ? "Saved." : staff ? "Your server is up." : "Sent to staff. You'll see it in Servers when they say yes."); onDone(r.slug); },
    onError: problem,
  });
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (f.name.trim().length > 1) save.mutate(); }}>
      <label className="grid gap-1.5 text-sm font-bold">Name<input required minLength={2} maxLength={30} value={f.name} onChange={(e) => set("name")(e.target.value)} className={field} /></label>
      <label className="grid gap-1.5 text-sm font-bold">What's it about?<input maxLength={160} value={f.about} onChange={(e) => set("about")(e.target.value)} className={field} /></label>
      <label className="grid gap-1.5 text-sm font-bold">Rules<textarea maxLength={600} rows={3} value={f.rules} onChange={(e) => set("rules")(e.target.value)} className={field} /></label>
      <div role="group" aria-label="Color" className="flex flex-wrap gap-2">{SERVER_COLORS.map((c, i) => <button key={c} type="button" aria-label={`Color ${i + 1}`} aria-pressed={f.color === c} onClick={() => set("color")(c)} className={`size-11 rounded-full border-4 ${f.color === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />)}</div>
      <button type="submit" disabled={save.isPending || f.name.trim().length < 2} className={`${solid} justify-self-start`}>{save.isPending ? "Checking…" : start ? "Save" : staff ? "Make it" : "Send to staff"}</button>
    </form>
  );
}

function Card({ s, cover }: { s: ServerCard; cover: string | undefined }) {
  const [broken, setBroken] = useState<string | null>(null), art = cover && cover !== broken ? cover : null;
  return (
    <Link to="/servers/$slug" params={{ slug: s.slug }} className={`relative isolate flex flex-col justify-end overflow-hidden rounded-3xl p-5 transition-transform active:scale-[0.98] ${art ? "min-h-64 text-white" : "min-h-52 text-black"}`} style={{ background: s.color }}>
      {art && <><img src={art} alt="" loading="lazy" onError={() => setBroken(art)} className="absolute inset-0 -z-10 size-full object-cover" /><span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-transparent" /></>}
      {s.fresh && <span className={`absolute right-4 top-4 rounded-full px-2.5 py-1 text-xs font-bold ${art ? "text-black" : "bg-black text-white"}`} style={art ? { background: s.color } : undefined}>New</span>}
      <span className="break-words font-display text-3xl font-extrabold leading-none">{s.name}</span>
      <span className="mt-2 line-clamp-3 text-base font-medium leading-snug">{s.about}</span>
      <span className="mt-4 text-sm font-bold">{people(s.members)}{s.today > 0 && `, ${s.today} ${s.today === 1 ? "message" : "messages"} today`}</span>
    </Link>
  );
}
const heading = "mt-10 font-display text-xl font-extrabold";
const grid = "mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3";

export function ServersPage({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery(serversQuery(userId)), covers = useQuery(coversQuery(userId)).data;
  const [making, setMaking] = useState(false);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["servers"] });
  const decide = useMutation({ mutationFn: (v: { id: string; yes: boolean }) => serverRpc("wc91_decide", { p_server: v.id, p_yes: v.yes }), onSuccess: refresh, onError: problem });
  const d = list.data;
  if (list.isError) return <p role="alert" className="mt-8 text-sm text-muted-foreground">Servers didn't load. <button type="button" onClick={() => void list.refetch()} className="underline">Try again</button></p>;
  if (!d) return <div role="status" aria-label="Loading servers" className="wc-tg-wait mt-8 h-56 rounded-3xl bg-card" />;
  const mine = d.servers.filter((s) => s.joined), rest = d.servers.filter((s) => !s.joined);
  return (
    <>
      {d.asked.length > 0 && <section aria-label="Asked for" className="mt-8 rounded-3xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-extrabold">{d.staff ? "People are asking for" : "Waiting on staff"}</h2>
        <ul className="mt-2 divide-y divide-border">{d.asked.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1 basis-48"><strong className="block">{a.name}</strong><span className="block text-sm text-muted-foreground">{a.about}{a.by && !a.mine && ` (@${a.by})`}</span></span>
            {d.staff && <button type="button" disabled={decide.isPending} aria-label={`Open ${a.name}`} onClick={() => decide.mutate({ id: a.id, yes: true })} className={solid}>Open it</button>}
            <button type="button" disabled={decide.isPending} aria-label={`${d.staff ? "Say no to" : "Take back"} ${a.name}`} onClick={() => decide.mutate({ id: a.id, yes: false })} className={line}>{d.staff ? "No" : "Take back"}</button>
          </li>
        ))}</ul>
      </section>}
      <ServerBattles userId={userId} />
      {mine.length > 0 && <><h2 className={heading}>Yours</h2><div className={grid}>{mine.map((s) => <Card key={s.id} s={s} cover={covers?.[s.id]} />)}</div></>}
      {rest.length > 0 && <><h2 className={heading}>{mine.length ? "More to join" : "Find your people"}</h2><div className={grid}>{rest.map((s) => <Card key={s.id} s={s} cover={covers?.[s.id]} />)}</div></>}
      <section className="mt-10 rounded-3xl border-2 border-dashed border-border p-6">
        <h2 className="font-display text-xl font-extrabold">{d.staff ? "Make a server" : "Don't see your thing?"}</h2>
        {making
          ? <div className="mt-4 max-w-md"><ServerForm staff={d.staff} onDone={(slug) => { setMaking(false); refresh(); if (slug) void navigate({ to: "/servers/$slug", params: { slug } }); }} /></div>
          : <><p className="mt-2 max-w-md text-muted-foreground">{d.staff ? "It opens right away, and you run it." : "Ask for a server. If staff say yes, you run it."}</p><button type="button" onClick={() => setMaking(true)} className={`${solid} mt-4`}>{d.staff ? "Make one" : "Ask for one"}</button></>}
      </section>
    </>
  );
}
