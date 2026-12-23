import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { GoLive, LivePanel } from "@/components/Live";

export const Route = createFileRoute("/_authenticated/live/")({
  head: () => ({
    meta: [
      { title: "Live — WONTCHANGE" },
      { name: "description", content: "Go live with your friends on WONTCHANGE." },
      { property: "og:title", content: "Live — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
  component: LiveHome,
});

function LiveHome() {
  const { userId } = Route.useRouteContext();
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-12">
      <h1 className="mb-8 font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl">LIVE.</h1>
      <LivePanel userId={userId} grid />
      <div className="mx-auto mt-14 max-w-xl">
        <h2 className="mb-6 flex items-center gap-4 font-display text-base font-bold tracking-wider after:h-px after:flex-1 after:bg-border">GO LIVE</h2>
        <GoLive userId={userId} />
      </div>
    </main>
  );
}
