import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { NotificationsPanel } from "@/components/wontchange-v61-activity";
export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — WONTCHANGE" },
      {
        name: "description",
        content: "WONTCHANGE activity from comments, followers, likes and messages.",
      },
      { property: "og:title", content: "Notifications — WONTCHANGE" },
      {
        property: "og:description",
        content: "WONTCHANGE activity from comments, followers, likes and messages.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Notifications,
});
function Notifications() {
  const { userId } = Route.useRouteContext();
  const navigate = useNavigate();
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <NotificationsPanel
        client={supabase}
        currentUserId={userId}
        Button={Button}
        onOpenChat={(id, invite) =>
          void navigate({ to: "/messages", search: invite ? { view: "invites" } : { chat: id } })
        }
      />
    </main>
  );
}
