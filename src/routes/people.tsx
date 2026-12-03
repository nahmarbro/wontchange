import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { membersQuery } from "@/lib/profiles";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";

export const Route = createFileRoute("/people")({
  loader: ({ context }) => context.queryClient.ensureQueryData(membersQuery()),
  head: () => ({
    meta: [
      { title: "People — WONTCHANGE" },
      { name: "description", content: "Everyone in the WONTCHANGE community." },
      { property: "og:title", content: "People — WONTCHANGE" },
      { property: "og:description", content: "Everyone in the WONTCHANGE community." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: People,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function People() {
  const { data: members } = useSuspenseQuery(membersQuery());
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-12">
      <h1 className="font-display text-6xl font-extrabold leading-none tracking-tight sm:text-7xl">PEOPLE.</h1>
      <p className="mt-4 text-sm text-muted-foreground">Friends of WONTCHANGE.</p>
      {members.length === 0 ? (
        <p className="mt-10 text-sm text-muted-foreground">No members yet. Be the first to join.</p>
      ) : (
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((m) => (
            <Link key={m.id} to="/u/$username" params={{ username: m.username }} className="flex items-center gap-3 border border-border bg-card p-4 hover:border-foreground/40">
              <ProfileAvatar src={m.avatar_url} name={m.display_name || m.username} className="size-12" />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-bold">
                  <span className="truncate">{m.display_name || m.username}</span>
                  {m.verified && <VerifiedBadge />}
                </p>
                <p className="truncate text-xs text-muted-foreground">@{m.username}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
