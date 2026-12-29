import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { Together } from "@/components/Together";
import { useUser } from "@/lib/session";
import { TABS, type Tab } from "@/lib/together";

export const Route = createFileRoute("/together")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => (TABS.includes(search.tab as Tab) ? { tab: search.tab as Tab } : {}),
  head: () => ({
    meta: [
      { title: "Together — WONTCHANGE" },
      { name: "description", content: "Blind posts, photo chains, slow mail and time capsules with your friends." },
      { property: "og:title", content: "Together — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function Page() {
  const { user, ready } = useUser();
  const { tab = "blind" } = Route.useSearch();
  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <h1 className="font-display text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">TOGETHER.</h1>
      <p className="mt-3 text-sm text-muted-foreground">Things to do with your friends when you're not live.</p>
      {ready && !user && <Link to="/auth" className="mt-8 inline-block rounded-full bg-primary px-7 py-3.5 text-sm font-bold text-primary-foreground transition-transform active:scale-95">Sign in to join</Link>}
      {user && <Together userId={user.id} tab={tab} />}
    </main>
  );
}
