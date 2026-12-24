import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { TagsPage } from "@/components/Tags";

export const Route = createFileRoute("/_authenticated/tags")({
  head: () => ({
    meta: [
      { title: "Tags — WONTCHANGE" },
      { name: "description", content: "Custom tags for verified members." },
      { property: "og:title", content: "Tags — WONTCHANGE" },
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
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-[clamp(2.25rem,11vw,3.75rem)] font-extrabold leading-none tracking-tight">TAGS.</h1>
      <TagsPage />
    </main>
  );
}
