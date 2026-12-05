import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/lib/session";
import { MusicSelection } from "@/components/wontchange-v6-social";
import { Button } from "@/components/ui/button";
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
    <main className="mx-auto max-w-3xl px-5 py-10">
      <MusicSelection client={supabase} currentUserId={user?.id ?? null} Button={Button} />
    </main>
  );
}
