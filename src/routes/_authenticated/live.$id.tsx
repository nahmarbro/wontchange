import { useEffect } from "react";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { joinLive, useLiveDock } from "@/lib/live-dock";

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
  const { id } = Route.useParams();
  const dock = useLiveDock();
  // Opening somebody else's live would cut off everyone watching yours.
  const hosting = dock.hosting && dock.id !== id ? dock.id : null;
  useEffect(() => { if (!hosting) joinLive(id); }, [hosting, id]);
  // The live itself is drawn by LiveDock, on top of this.
  if (!hosting) return null;
  return <main className="mx-auto max-w-xl px-5 py-24 text-center"><h1 className="font-display text-3xl font-extrabold">You're live right now.</h1><p className="mt-3 text-sm text-muted-foreground">End your live before you open another one.</p><Link to="/live/$id" params={{ id: hosting }} className="mt-6 inline-block text-sm underline">Back to your live</Link></main>;
}
