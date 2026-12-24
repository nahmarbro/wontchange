import { createFileRoute, Link, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { BoardOpen, BoardShelf, EveryonesPins } from "@/components/BoardShelf";
import { useUser } from "@/lib/session";

const TABS = ["boards", "pins", "mine"] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { boards: "Everyone's", pins: "Pins", mine: "Mine" };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/boards")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab; board?: string } => ({
    ...(TABS.includes(search.tab as Tab) ? { tab: search.tab as Tab } : {}),
    ...(typeof search.board === "string" && ID.test(search.board) ? { board: search.board } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Boards — WONTCHANGE" },
      { name: "description", content: "Fits people are saving and pinning on WONTCHANGE." },
      { property: "og:title", content: "Boards — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Boards,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function Boards() {
  const { user, ready } = useUser();
  const { tab = "boards", board } = Route.useSearch();
  const navigate = useNavigate();
  const viewer = user?.id ?? null;
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      {!ready ? null : board ? <BoardOpen key={board} id={board} viewer={viewer} onDeleted={() => void navigate({ to: "/boards", search: { tab: "mine" } })} /> : <>
        <h1 className="font-display text-5xl font-extrabold leading-none tracking-tight sm:text-7xl">BOARDS.</h1>
        <p className="mt-3 text-sm text-muted-foreground">What people are saving and pinning.</p>
        <div role="tablist" aria-label="Boards" className="mt-5 flex w-fit rounded-full border border-border bg-card p-1">
          {TABS.filter((t) => t !== "mine" || user).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => void navigate({ to: "/boards", search: t === "boards" ? {} : { tab: t } })} className={`min-h-10 rounded-full px-4 text-[13px] font-bold transition-colors ${tab === t ? "bg-foreground text-background" : ""}`}>{LABEL[t]}</button>)}
        </div>
        {tab === "pins" ? <EveryonesPins viewer={viewer} />
          : tab === "mine" ? (user ? <><p className="mt-4 text-sm text-muted-foreground">Everyone can see your boards. Open one to change that.</p><BoardShelf owner={user.id} viewer={viewer} empty="No boards yet. Tap the bookmark on any post to start one." /></> : <p className="mt-5 text-sm"><Link to="/auth" className="font-bold underline">Sign in</Link> to make your own boards.</p>)
          : <BoardShelf viewer={viewer} empty="No boards yet. Tap the bookmark on any post to start the first one." />}
      </>}
    </main>
  );
}
