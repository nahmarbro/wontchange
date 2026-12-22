import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ChangeMyMind, ThenNowCard } from "@/components/Minds";
import { useUser } from "@/lib/session";

export const Route = createFileRoute("/minds")({
  head: () => ({
    meta: [
      { title: "Change my mind — WONTCHANGE" },
      { name: "description", content: "Post what you believe and see if anyone can change your mind." },
      { property: "og:title", content: "Change my mind — WONTCHANGE" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Minds,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function Minds() {
  const { user, ready } = useUser();
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <h1 className="font-display text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">CHANGE MY MIND.</h1>
      <p className="mt-4 text-sm text-muted-foreground">Post what you believe. If someone flips you, they get the credit on their profile.</p>
      {ready && !user && <Link to="/auth" className="mt-8 inline-block bg-primary px-5 py-3 text-xs font-bold tracking-wider text-primary-foreground">SIGN IN TO JOIN</Link>}
      {user && <><ThenNowCard userId={user.id} /><ChangeMyMind userId={user.id} /></>}
    </main>
  );
}
