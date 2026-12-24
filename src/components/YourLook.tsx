import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Lock } from "lucide-react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { supabase } from "@/integrations/supabase/client";
import { readableOn } from "@/lib/readable-on";
import { BUBBLES, bubbleStyle, frameClass, FRAMES, lookColor, NAMES, nameClass, PLAIN, ROWS, setLooks, TABS, useLookPick, type LookPick, type RowName } from "@/lib/looks";

async function lookRpc(fn: "wc97_list" | "wc97_mine" | "wc97_set", args: Record<string, unknown> = {}) {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Something went wrong. Try again.");
  return r.data as unknown;
}
type Mine = { app_color: string | null; chrome: boolean };
const listQuery = { queryKey: ["all-looks"], queryFn: async () => { const list = ((await lookRpc("wc97_list")) as LookPick[] | null) ?? []; setLooks(list); return list; }, staleTime: 5 * 60_000, refetchInterval: 10 * 60_000, retry: false } as const;
const mineQuery = (userId: string | null) => ({ queryKey: ["my-look", userId], enabled: !!userId, queryFn: () => lookRpc("wc97_mine") as Promise<Mine | null>, staleTime: 5 * 60_000, retry: false }) as const;

/** Loads everybody's looks for the whole app, and puts on your own app color. */
export function Looks({ userId }: { userId: string | null }) {
  useQuery(listQuery);
  const color = useQuery(mineQuery(userId)).data?.app_color ?? null;
  useEffect(() => {
    if (!color || !userId) return;
    const root = document.documentElement.style, set = { "--primary": color, "--primary-foreground": readableOn(color), "--ring": color };
    for (const [k, v] of Object.entries(set)) root.setProperty(k, v);
    return () => { for (const k of Object.keys(set)) root.removeProperty(k); };
  }, [color, userId]);
  return null;
}

const COLORS = [["Pink", "#ff5fa2"], ["Gold", "#ffd400"], ["Ice", "#3ddcff"], ["Acid", "#8dff6e"], ["Violet", "#b79bff"], ["Red", "#ff4d4d"]] as const;
function Colors({ label, value, none, onPick }: { label: string; value: string | null; none: string; onPick: (c: string | null) => void }) {
  return <div role="group" aria-label={label} className="grid gap-2"><h2 className="font-bold">{label}</h2><div className="flex flex-wrap items-center gap-2"><button type="button" aria-pressed={!value} onClick={() => onPick(null)} className={`min-h-11 rounded-full border-2 px-4 text-xs font-bold ${value ? "border-border" : "border-foreground"}`}>{none}</button>{COLORS.map(([name, c]) => <button key={c} type="button" aria-label={name} aria-pressed={value === c} onClick={() => onPick(c)} className={`size-11 rounded-full border-4 ${value === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />)}<label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-bold">Your own<input type="color" aria-label={`${label}, your own`} value={value ?? "#ff5fa2"} onChange={(e) => onPick(e.target.value)} className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-transparent" /></label></div></div>;
}
function Choices<T extends string>({ label, options, value, locked, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T; locked?: T; onPick: (v: T) => void }) {
  return <div role="group" aria-label={label} className="grid gap-2"><h2 className="font-bold">{label}</h2><div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{options.map(([v, name]) => <button key={v} type="button" aria-pressed={value === v} disabled={locked === v} onClick={() => onPick(v)} className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold disabled:opacity-60 ${value === v ? "bg-primary text-primary-foreground" : "bg-card"}`}>{locked === v && <Lock aria-label="Locked" className="size-3.5" />}{name}</button>)}</div></div>;
}

/** Settings: how you show up for everybody, plus your own app color. */
export function YourLook({ userId, username, avatar }: { userId: string; username: string; avatar: string | null }) {
  const qc = useQueryClient(), list = useQuery(listQuery), mine = useQuery(mineQuery(userId)), saved = useLookPick(userId);
  const [draft, setDraft] = useState<Partial<LookPick & { app_color: string | null }>>({});
  const look = { ...PLAIN, ...saved, ...draft }, app = draft.app_color !== undefined ? draft.app_color : mine.data?.app_color ?? null;
  const change = (next: typeof draft) => setDraft((d) => ({ ...d, ...next }));
  const save = useMutation({
    mutationFn: () => lookRpc("wc97_set", { p: draft }),
    onSuccess: async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["all-looks"] }), qc.invalidateQueries({ queryKey: ["my-look"] })]); setDraft({}); toast.success("Your look is saved."); },
    onError: (e) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); },
  });
  if (list.isError || mine.isError) return <p role="alert" className="text-sm">Your look didn't load. Try again in a moment.</p>;
  if (list.isPending || mine.isPending) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;
  const move = (row: RowName, by: number) => { const rows = [...look.rows], at = rows.indexOf(row); rows.splice(at, 1); rows.splice(at + by, 0, row); change({ rows }); };
  return (
    <form className="grid gap-7 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div aria-label="Preview" className="grid justify-items-center gap-4 rounded-3xl bg-card p-6">
        <ProfileAvatar src={avatar} name={username} look={look} className="size-28 text-3xl" />
        <p className={`text-4xl font-bold ${nameClass(look)}`} style={lookColor(look)}>{username}</p>
        <p className="justify-self-end rounded-2xl bg-muted px-4 py-2.5 text-base text-black" style={bubbleStyle(look)}>pull up to the live</p>
      </div>
      <Choices label="Name" options={NAMES} value={look.name} onPick={(name) => change({ name })} />
      <Choices label="Picture frame" options={FRAMES} value={look.frame} locked={mine.data?.chrome ? undefined : "chrome"} onPick={(frame) => change({ frame })} />
      {!mine.data?.chrome && <p className="-mt-5 text-muted-foreground">Win 5 live games in one week to unlock chrome.</p>}
      <Choices label="Chat bubble" options={BUBBLES} value={look.bubble} onPick={(bubble) => change({ bubble })} />
      <Colors label="Color for your name, frame and bubble" none="Normal" value={look.color} onPick={(color) => change({ color })} />
      <Colors label="App color, only you see it" none="White" value={app} onPick={(app_color) => change({ app_color })} />
      <div className="grid gap-2"><h2 className="font-bold">Order on your profile</h2><ol className="grid gap-2">{look.rows.map((r, i) => <li key={r} className="flex min-h-12 items-center gap-2 rounded-xl bg-card pl-4 pr-1"><span className="flex-1 font-medium">{ROWS[r]}</span><button type="button" aria-label={`Move ${ROWS[r]} up`} disabled={i === 0} onClick={() => move(r, -1)} className="grid size-11 place-items-center disabled:opacity-30"><ArrowUp aria-hidden className="size-4" /></button><button type="button" aria-label={`Move ${ROWS[r]} down`} disabled={i === look.rows.length - 1} onClick={() => move(r, 1)} className="grid size-11 place-items-center disabled:opacity-30"><ArrowDown aria-hidden className="size-4" /></button></li>)}</ol></div>
      <Choices label="What people see first" options={TABS} value={look.tab} onPick={(tab) => change({ tab })} />
      <button type="submit" disabled={save.isPending || !Object.keys(draft).length} className="sticky bottom-4 min-h-12 rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60">{save.isPending ? "Saving…" : "Save"}</button>
    </form>
  );
}
