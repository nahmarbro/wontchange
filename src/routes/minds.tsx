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
    <main className="mx-auto max-w-xl px-5 py-8">
      <h1 aria-label="Change my mind" className="flex flex-col items-start font-display text-[clamp(2.25rem,12.5vw,5rem)] font-extrabold leading-none tracking-tight text-black">
        <span aria-hidden className="wc-mind-slab rounded-xl bg-[#ff4f9a] px-3 pb-1.5 pt-1">CHANGE</span>
        <span aria-hidden className="wc-mind-slab -mt-1 ml-[18%] rotate-[-4deg] rounded-xl bg-[#c6ff1a] px-3 pb-1.5 pt-1">MY</span>
        <span aria-hidden className="wc-mind-slab -mt-1 rounded-xl bg-[#22d3ff] px-3 pb-1.5 pt-1">MIND.</span>
      </h1>
      <p className="mt-5 text-base">Post what you believe. If someone flips you, they get the credit on their profile.</p>
      {ready && !user && <Link to="/auth" className="mt-8 inline-block rounded-full bg-primary px-7 py-3.5 text-sm font-bold text-primary-foreground transition-transform active:scale-95">Sign in to join</Link>}
      {user && <><ThenNowCard userId={user.id} /><ChangeMyMind userId={user.id} /></>}
    </main>
  );
}
