import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { ProfileAvatar } from "@/components/ProfileBits";
import { circleRpc, CODE, keepInvite, type CirclePerson } from "@/lib/circle";
import { useUser } from "@/lib/session";

export const Route = createFileRoute("/join/$code")({
  head: () => ({
    meta: [
      { title: "You're invited — WONTCHANGE" },
      { name: "description", content: "A friend invited you to WONTCHANGE. A place for friends and clothes." },
      { property: "og:title", content: "You're invited to WONTCHANGE" },
      { property: "og:description", content: "A friend wants you here. A place for friends and clothes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Join,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

function Join() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const { user, ready } = useUser();
  const host = useQuery({ queryKey: ["invite-from", code], queryFn: () => (CODE.test(code) ? circleRpc<CirclePerson | null>("wc90_who", { p_code: code }) : null), staleTime: 60_000, retry: 1 });
  const p = host.data;
  const join = () => { if (p) keepInvite(code); void navigate({ to: "/auth" }); };
  return (
    <main className="mx-auto grid min-h-[70vh] max-w-md content-center px-4 py-12">
      {host.isPending || !ready ? <div role="status" aria-label="Opening your invite" className="wc-tg-wait h-80 rounded-3xl bg-card" /> : (
        <div className="wc-tg-rise rounded-3xl bg-[#ffd400] p-7 text-black">
          {p && <ProfileAvatar src={p.avatar_url} name={p.name} className="size-24 border-4 border-black" />}
          <h1 className="mt-5 break-words font-display text-4xl font-extrabold leading-none">{p ? `${p.name} wants you here` : "Come join us"}</h1>
          <p className="mt-4 text-base font-medium">{p ? (user ? "You're already on Wontchange, so go say hi." : `Wontchange is a place for friends and clothes. When you join, you and @${p.username} follow each other, and they'll ask you into their Circle.`) : "That invite link doesn't work anymore, but you can still join."}</p>
          {user
            ? <Link to={p ? "/u/$username" : "/"} params={p ? { username: p.username } : undefined as never} className="mt-6 grid min-h-14 place-items-center rounded-full bg-black px-6 font-display text-lg font-extrabold text-white">{p ? `See @${p.username}` : "Go to the feed"}</Link>
            : <button type="button" onClick={join} className="mt-6 min-h-14 w-full rounded-full bg-black px-6 font-display text-lg font-extrabold text-white transition-transform active:scale-95">Join</button>}
        </div>
      )}
    </main>
  );
}
