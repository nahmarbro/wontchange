import { useUnblocked } from "@/lib/blocks";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { feedQuery } from "@/lib/posts";
import { PostCard } from "@/components/PostCard";

export const Route = createFileRoute("/tag/$tag")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(feedQuery({ tag: params.tag.toLowerCase() })),
  head: ({ params }) => ({
    meta: [
      { title: `#${params.tag} — WONTCHANGE` },
      { name: "description", content: `Posts tagged #${params.tag} on WONTCHANGE.` },
      { property: "og:title", content: `#${params.tag} — WONTCHANGE` },
      { property: "og:description", content: `Posts tagged #${params.tag} on WONTCHANGE.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TagPage,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10 text-sm">No such tag.</main>,
});

function TagPage() {
  const { tag } = Route.useParams();
  const { keep } = useUnblocked();
  const data = keep(useSuspenseQuery(feedQuery({ tag: tag.toLowerCase() })).data, (p) => p.author.id);
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-12">
      <h1 className="break-all font-display text-5xl font-extrabold tracking-tight">#{tag.toUpperCase()}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{data.length} post{data.length === 1 ? "" : "s"}</p>
      {data.length === 0 && <Link to="/" className="mt-6 inline-block text-xs underline">BACK TO THE FEED</Link>}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((p, i) => <PostCard key={p.id} post={p} eager={i < 3} />)}
      </div>
    </main>
  );
}
