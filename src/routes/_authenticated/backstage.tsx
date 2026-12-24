import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { BackstagePage } from "@/components/Backstage";

export const Route = createFileRoute("/_authenticated/backstage")({
  head: () => ({
    meta: [
      { title: "Backstage — WONTCHANGE" },
      { name: "description", content: "For the people who help run WONTCHANGE." },
      { property: "og:title", content: "Backstage — WONTCHANGE" },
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
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-[clamp(2.25rem,11vw,3.75rem)] font-extrabold leading-none tracking-tight">BACKSTAGE.</h1>
      <p className="mt-3 max-w-md text-muted-foreground">For the people who help run Wontchange.</p>
      <BackstagePage userId={userId} />
    </main>
  );
}
