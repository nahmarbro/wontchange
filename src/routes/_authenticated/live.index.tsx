import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { GoLive } from "@/components/Live";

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
    <main className="mx-auto max-w-xl px-5 py-10">
      <h1 className="mb-8 font-display text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">GO LIVE.</h1>
      <GoLive userId={userId} />
    </main>
  );
}
