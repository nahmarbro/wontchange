import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { CirclePage } from "@/components/Circle";

export const Route = createFileRoute("/_authenticated/circle")({
  head: () => ({
    meta: [
      { title: "Your Circle — WONTCHANGE" },
      { name: "description", content: "The people you're really close with on WONTCHANGE." },
      { property: "og:title", content: "Your Circle — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CircleRoute,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function CircleRoute() {
  const { userId } = Route.useRouteContext();
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-5xl font-extrabold leading-none tracking-tight sm:text-6xl">CIRCLE.</h1>
      <p className="mt-3 max-w-md text-muted-foreground">The people you're really close with. They come first in your stories and lives.</p>
      <CirclePage userId={userId} />
    </main>
  );
}
