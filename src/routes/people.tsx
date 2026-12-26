import { useUnblocked } from "@/lib/blocks";
import { createFileRoute, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Dices, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { LiveList } from "@/lib/live";
import { membersQuery } from "@/lib/profiles";
import { useUser } from "@/lib/session";
import { PeopleGrid, PeoplePile, todaysOrder } from "@/components/PeopleWall";

export const Route = createFileRoute("/people")({
  loader: ({ context }) => context.queryClient.ensureQueryData(membersQuery()),
  head: () => ({
    meta: [
      { title: "People — WONTCHANGE" },
      { name: "description", content: "Everyone in the WONTCHANGE community." },
      { property: "og:title", content: "People — WONTCHANGE" },
      { property: "og:description", content: "Everyone in the WONTCHANGE community." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: People,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

type Show = "all" | "following" | "new";

function People() {
  const { data } = useSuspenseQuery(membersQuery());
  const { user } = useUser();
  const me = user?.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const key = ["my-follows", me];
  const follows = useQuery({
    queryKey: key, enabled: !!me,
    queryFn: async () => {
      const r = await supabase.from("user_follows").select("following_id").eq("follower_id", me!);
      if (r.error) throw r.error;
      return r.data.map((row) => row.following_id);
    },
  });
  const lives = useQuery({
    queryKey: ["people-live", me], enabled: !!me, retry: false, refetchInterval: 60_000,
    queryFn: async () => {
      const r = await supabase.rpc("wc70_list" as never);
      if (r.error) throw r.error;
      return Object.fromEntries(((r.data as unknown as LiveList | null)?.lives ?? []).map((l) => [l.username, l.id]));
    },
  });
  const set = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => {
      const r = on ? await supabase.from("user_follows").insert({ follower_id: me!, following_id: id }) : await supabase.from("user_follows").delete().eq("follower_id", me!).eq("following_id", id);
      // Already following them from another tab is fine.
      if (r.error && r.error.code !== "23505") throw r.error;
    },
    onMutate: async ({ id, on }) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<string[]>(key, (all = []) => (on ? [...all.filter((x) => x !== id), id] : all.filter((x) => x !== id)));
    },
    onError: () => { toast.error("That didn't save. Try again."); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: key }); },
  });
  const ids = useMemo(() => new Set(follows.data), [follows.data]);
  // Nothing to press until we know who you follow.
  const follow = me && follows.data ? { ids, toggle: (id: string) => set.mutate({ id, on: !ids.has(id) }) } : null;
  const { keep } = useUnblocked();
  const members = useMemo(() => keep(data.filter((m) => !m.suspended), (m) => m.id), [data, keep]);
  const pile = useMemo(() => todaysOrder(members.filter((m) => m.id !== me), new Date().toISOString().slice(0, 10)), [members, me]);
  const live = lives.data ?? {};
  const term = q.trim().replace(/^@/, "").toLowerCase();
  let shown = members;
  if (show === "following") shown = shown.filter((m) => ids.has(m.id));
  if (show === "new") shown = [...shown].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (term) shown = shown.filter((m) => m.username.toLowerCase().includes(term) || (m.display_name || "").toLowerCase().includes(term));
  shown = [...shown.filter((m) => live[m.username]), ...shown.filter((m) => !live[m.username])];
  const surprise = () => { const pick = pile[Math.floor(Math.random() * pile.length)]; if (pick) void navigate({ to: "/u/$username", params: { username: pick.username } }); };
  const tabs: [Show, string][] = [["all", `Everybody ${members.length}`], ...(follow ? [["following", "Following"] as [Show, string]] : []), ["new", "Newest"]];
  return (
    <main className="mx-auto max-w-6xl overflow-x-clip px-4 py-6 sm:px-8 sm:py-10">
      <div className="flex items-end justify-between gap-3">
        <h1 className="font-display text-[clamp(1.75rem,9.5vw,6rem)] font-extrabold leading-none tracking-tight">PEOPLE.</h1>
        {pile.length > 0 && <button type="button" onClick={surprise} aria-label="Surprise me with somebody's profile" className="wc-dice grid size-14 shrink-0 place-items-center rounded-2xl bg-foreground text-background transition-transform active:scale-90"><Dices aria-hidden className="size-7" /></button>}
      </div>
      {!term && <PeoplePile members={pile} follow={follow} />}
      <div className="sticky top-2 z-10 mt-10 grid gap-2 rounded-3xl border border-border bg-background/85 p-2 backdrop-blur-md sm:grid-cols-[1fr_auto]">
        <label className="flex min-h-11 items-center gap-2 rounded-full bg-card px-4"><Search aria-hidden className="size-4 shrink-0" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find somebody" aria-label="Search people" className="min-w-0 flex-1 bg-transparent py-2 text-base focus:outline-hidden" /></label>
        <div role="group" aria-label="Who to show" className="wc-feed-row flex overflow-x-auto">
          {tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition-colors ${show === id ? "bg-foreground text-background" : ""}`}>{label}</button>)}
        </div>
      </div>
      {shown.length === 0
        ? <p className="mt-10 text-center text-sm text-muted-foreground">{members.length === 0 ? "No members yet. Be the first to join." : term ? "No one matches that search." : "You're not following anybody yet. Swipe through the pile up top."}</p>
        : <PeopleGrid key={show} members={shown} live={live} follow={follow} me={me} />}
    </main>
  );
}
