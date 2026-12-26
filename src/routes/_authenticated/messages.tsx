import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { CallButtons } from "@/components/CallButtons";
import { InboxNotes } from "@/components/InboxNotes";
import { ConversationBackground, ConversationTools } from "@/components/ConversationTools";
import { MessagesPanel } from "@/components/wontchange-v6-social";
import { reportContent } from "@/lib/posts.functions";
import { getGroupPictures } from "@/lib/group-pictures.functions";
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
  const navigate = useNavigate();
  const report = useServerFn(reportContent);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [activeChat, setActiveChat] = useState(chat ?? "");
  // An open chat fills the rest of a phone's screen. The menu above it wraps onto more rows for some people, so measure it.
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = main.current;
    if (!node) return;
    const fit = () => node.style.setProperty("--wc-chat-top", `${Math.round(node.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    window.addEventListener("resize", fit);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    watch?.observe(document.body);
    return () => { window.removeEventListener("resize", fit); watch?.disconnect(); };
  }, []);
  const pictures = useQuery({
    queryKey: ["group-pictures", groupIds.join(",")],
    queryFn: () => getGroupPictures({ data: { chatIds: groupIds } }),
    enabled: groupIds.length > 0,
    staleTime: 30 * 60_000,
    retry: false,
  });
  return (
    <main ref={main} className={`mx-auto max-w-5xl sm:px-6 sm:py-5 ${activeChat ? "" : "px-2 py-5"}`}>
      {!chat && !view && !activeChat && <InboxNotes userId={userId} onChat={(id) => void navigate({ to: "/messages", search: { chat: id } })} />}
      <MessagesPanel
        key={chat ?? view ?? "inbox"}
        client={supabase}
        currentUserId={userId}
        Button={Button}
        embedded
        threadBackground={(chatId) => <ConversationBackground chatId={chatId} />}
        threadTools={(chatId, kind, extra) => <ConversationTools chatId={chatId} userId={userId} kind={kind} extra={extra} />}
        directActions={(chatId, other) => <CallButtons chatId={chatId} peer={{ id: other.id, username: other.label, avatar_url: other.avatarUrl }} />}
        onReport={async (profileId, words, reason) => {
          try { await report({ data: { profileId, reason: `MESSAGE "${words.slice(0, 300)}": ${reason}` } }); toast.success("Thanks. A moderator will look at it. You can block them from their profile."); }
          catch { toast.error("Couldn't send the report. Try again."); }
        }}
        onActiveChange={setActiveChat}
        groupAvatars={pictures.data?.pictures ?? {}}
        onGroupIds={(ids) => setGroupIds((current) => (current.join(",") === ids.join(",") ? current : ids))}
        initialInvites={view === "invites"}
        {...(chat ? { initialChatId: chat } : {})}
      />
    </main>
  );
}
