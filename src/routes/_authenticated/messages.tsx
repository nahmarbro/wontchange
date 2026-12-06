import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { InboxNotes } from "@/components/InboxNotes";
import { MessagesPanel } from "@/components/wontchange-v6-social";
export const Route = createFileRoute("/_authenticated/messages")({
  validateSearch: z.object({
    chat: z.string().uuid().optional(),
    view: z.enum(["invites"]).optional(),
  }).parse,
  head: () => ({
    meta: [
      { title: "Messages — WONTCHANGE" },
      {
        name: "description",
        content: "Your WONTCHANGE direct messages, group chats and invitations.",
      },
      { property: "og:title", content: "Messages — WONTCHANGE" },
      {
        property: "og:description",
        content: "Your WONTCHANGE direct messages, group chats and invitations.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Messages,
});
function Messages() {
  const { userId } = Route.useRouteContext();
  const { chat, view } = Route.useSearch();
  return (
    <main className="mx-auto max-w-5xl px-2 py-5 sm:px-6">
      {!chat && !view && <InboxNotes userId={userId} />}
      <MessagesPanel
        key={chat ?? view ?? "inbox"}
        client={supabase}
        currentUserId={userId}
        Button={Button}
        embedded
        initialInvites={view === "invites"}
        {...(chat ? { initialChatId: chat } : {})}
      />
    </main>
  );
}
