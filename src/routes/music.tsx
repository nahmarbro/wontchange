import { createFileRoute } from "@tanstack/react-router";
import { useUser } from "@/lib/session";
import { MusicRoom } from "@/components/MusicRoom";
export const Route = createFileRoute("/music")({
  head: () => ({
    meta: [
      { title: "Music Library — WONTCHANGE" },
      {
        name: "description",
        content: "Public member-uploaded music and your saved songs on WONTCHANGE.",
      },
      { property: "og:title", content: "Music Library — WONTCHANGE" },
      { property: "og:description", content: "Browse member-uploaded tracks on WONTCHANGE." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MusicPage,
});
function MusicPage() {
  const { user } = useUser();
  return (
    <main className="mx-auto max-w-5xl px-4 py-5 sm:py-8">
      <MusicRoom key={user?.id ?? "anon"} userId={user?.id ?? null} />
    </main>
  );
}
