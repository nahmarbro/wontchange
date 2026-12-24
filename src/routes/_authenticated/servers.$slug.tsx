import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { ServerRoom } from "@/components/ServerRoom";

export const Route = createFileRoute("/_authenticated/servers/$slug")({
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
  const { slug } = Route.useParams();
  return <ServerRoom key={slug} slug={slug} userId={userId} />;
}
