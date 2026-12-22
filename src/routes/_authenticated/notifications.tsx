import { DuoRequests } from "@/components/Duos";
import { useQuery } from "@tanstack/react-query";
import { appAnnouncementQuery } from "@/lib/posts";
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
  const { data: announcement } = useQuery(appAnnouncementQuery());
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      {announcement && (
        <aside className="mb-4 rounded border border-border bg-card px-3 py-2 text-sm" aria-label="App update reminder">
          <p className="font-semibold">App update posted</p>
          <time className="text-xs text-muted-foreground" dateTime={announcement.createdAt}>
            {new Date(announcement.createdAt).toLocaleDateString()}
          </time>
        </aside>
      )}
      <div className="mb-4"><DuoRequests userId={userId} /></div>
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
