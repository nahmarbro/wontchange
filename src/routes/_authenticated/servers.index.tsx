import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { ServersPage } from "@/components/Servers";

export const Route = createFileRoute("/_authenticated/servers/")({
  head: () => ({
    meta: [
      { title: "Servers — WONTCHANGE" },
      { name: "description", content: "Talk and share with people who are into the same things." },
      { property: "og:title", content: "Servers — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function Page() {
  const { userId } = Route.useRouteContext();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-12 sm:py-12">
      <h1 className="font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl">SERVERS.</h1>
      <p className="mt-3 max-w-md text-muted-foreground">Talk and share with people who are into the same things as you.</p>
      <ServersPage userId={userId} />
    </main>
  );
}
