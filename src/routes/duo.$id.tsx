import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DuoPage } from "@/components/DuoPage";
import { getDuo } from "@/lib/duos.functions";
import { useUser } from "@/lib/session";

export const Route = createFileRoute("/duo/$id")({
  head: () => ({
    meta: [
      { title: "Duo — WONTCHANGE" },
      { name: "description", content: "Two friends sharing one page on WONTCHANGE." },
      { property: "og:title", content: "Duo — WONTCHANGE" },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DuoRoute,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function DuoRoute() {
  const { id } = Route.useParams();
  const { user } = useUser();
  const duo = useQuery({ queryKey: ["duo", id], queryFn: () => getDuo({ data: { id } }), staleTime: 60_000, retry: false });
  if (duo.data) return <DuoPage key={id} duo={duo.data} userId={user?.id ?? null} />;
  return (
    <main className="mx-auto max-w-xl px-5 py-20 text-center">
      {duo.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : <>
        <h1 className="font-display text-3xl font-extrabold">{duo.isError ? "Couldn't load this duo" : "This duo isn't here"}</h1>
        <Link to="/people" className="mt-6 inline-block text-sm underline">See all members</Link>
      </>}
    </main>
  );
}
