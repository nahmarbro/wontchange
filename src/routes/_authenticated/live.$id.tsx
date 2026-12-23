import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { LiveRoom } from "@/components/Live";

export const Route = createFileRoute("/_authenticated/live/$id")({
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
  component: Room,
});

function Room() {
  const { userId } = Route.useRouteContext();
  const { id } = Route.useParams();
  return <LiveRoom key={id} liveId={id} userId={userId} />;
}
