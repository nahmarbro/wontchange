import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { serverRpc } from "@/components/Servers";

type Side = { id: string; slug: string; name: string; color: string; points: number; joined: boolean };
type Week = { ends: string; battles: { a: Side; b: Side }[] };
export const standing = (a: number, b: number) => (a + b ? Math.round((a / (a + b)) * 100) : 50);

/** Every open server is up against another one, Monday to Monday. */
export function ServerBattles({ userId }: { userId: string }) {
  const [last, setLast] = useState(false), [all, setAll] = useState(false);
  const week = useQuery({ queryKey: ["server-battles", userId, last], queryFn: () => serverRpc<Week>("wc99_week", { p_back: last ? 1 : 0 }), staleTime: 60_000, retry: false }).data;
  if (!week?.battles?.length && !last) return null;
  const list = week?.battles ?? [], shown = all ? list : list.slice(0, 3);
  const name = (s: Side, won: boolean) => <Link to="/servers/$slug" params={{ slug: s.slug }} className={`min-w-0 break-words font-display text-lg font-extrabold leading-tight sm:text-2xl ${won ? "underline decoration-4 underline-offset-4" : ""}`}>{s.name}</Link>;
  return (
    <section aria-label="Server battles" className="mt-10">
      <div className="flex items-baseline justify-between gap-3"><h2 className="font-display text-xl font-extrabold">{last ? "Last week's battles" : "This week's battles"}</h2><button type="button" onClick={() => setLast(!last)} className="min-h-11 shrink-0 text-sm underline">{last ? "This week" : "Last week"}</button></div>
      <p className="mt-1 text-sm text-muted-foreground">A message is 1 point and a photo is 3. Each member can earn 20 a day.</p>
      <ul className="mt-4 grid gap-3">{shown.map(({ a, b }) => <li key={a.id} className="overflow-hidden rounded-3xl text-black">
        <div className="grid grid-cols-2"><div className="grid min-w-0 content-between gap-4 p-4" style={{ background: a.color }}>{name(a, last && a.points > b.points)}<p className="text-2xl font-bold tabular-nums">{a.points}</p></div><div className="grid min-w-0 content-between justify-items-end gap-4 p-4 text-right" style={{ background: b.color }}>{name(b, last && b.points > a.points)}<p className="text-2xl font-bold tabular-nums">{b.points}</p></div></div>
        <div aria-hidden className="flex h-3 bg-white"><span className="bg-black" style={{ width: `${standing(a.points, b.points)}%` }} /></div>
      </li>)}</ul>
      {last && week && !list.length && <p className="mt-4 text-sm text-muted-foreground">No battles last week.</p>}
      {list.length > 3 && <button type="button" onClick={() => setAll(!all)} className="mt-3 min-h-11 text-sm font-bold underline">{all ? "Show fewer" : `See all ${list.length}`}</button>}
    </section>
  );
}
