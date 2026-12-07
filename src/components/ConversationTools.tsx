import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { InboxNotes } from "@/components/InboxNotes";
import { supabase } from "@/integrations/supabase/client";
import {
  CHAT_BACKGROUND_ACCEPT,
  CHAT_BACKGROUND_BUCKET,
  chatBackgroundPath,
  checkBackgroundFile,
} from "@/lib/chat-backgrounds";
import { clearChatBackground, getChatBackground, setChatBackground } from "@/lib/chat-backgrounds.functions";
import { GROUP_PICTURE_BUCKET } from "@/lib/group-pictures";
import {
  clearGroupPicture,
  getGroupAccess,
  setGroupModerator,
  setGroupPermissions,
  setGroupPicture,
} from "@/lib/group-pictures.functions";

const backgroundKey = (chatId: string) => ["chat-background", chatId];

/** The viewer's private background, drawn behind one conversation. Nobody else sees it. */
export function ConversationBackground({ chatId }: { chatId: string }) {
  const background = useQuery({
    queryKey: backgroundKey(chatId),
    queryFn: () => getChatBackground({ data: { chatId } }),
    staleTime: 30 * 60_000,
    refetchInterval: 50 * 60_000,
    retry: false,
  });
  const url = background.data?.url;
  if (!url) return null;
  return (
    <div className="wc6-thread-bg" aria-hidden="true" data-testid="chat-background">
      <img src={url} alt="" />
    </div>
  );
}

/** Compact, collapsible Notes and background settings for an open conversation. */
export function ConversationTools({ chatId, userId, kind }: { chatId: string; userId: string; kind?: string }) {
  const [panel, setPanel] = useState<"notes" | "background" | "group" | null>(null);
  const [status, setStatus] = useState("");
  const qc = useQueryClient();
  const background = useQuery({ queryKey: backgroundKey(chatId), queryFn: () => getChatBackground({ data: { chatId } }), staleTime: 30 * 60_000, retry: false });
  const hasBackground = Boolean(background.data?.url);
  const refresh = () => qc.invalidateQueries({ queryKey: backgroundKey(chatId) });
  const choose = useMutation({
    mutationFn: async (file: File) => {
      const problem = checkBackgroundFile(file);
      if (problem) throw new Error(problem);
      const photoPath = chatBackgroundPath(userId, file.type);
      const uploaded = await supabase.storage.from(CHAT_BACKGROUND_BUCKET).upload(photoPath, file, { contentType: file.type });
      if (uploaded.error) throw new Error("Could not upload this picture.");
      return setChatBackground({ data: { chatId, photoPath } });
    },
    onMutate: () => setStatus(""),
    onSuccess: () => { setStatus("Background saved. Only you can see it."); void refresh(); },
  });
  const reset = useMutation({
    mutationFn: () => clearChatBackground({ data: { chatId } }),
    onMutate: () => setStatus(""),
    onSuccess: () => { setStatus("Background removed."); void refresh(); },
  });
  const busy = choose.isPending || reset.isPending;
  const toggle = (next: "notes" | "background" | "group") => setPanel((current) => (current === next ? null : next));
  const pill = "rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-medium focus-visible:outline focus-visible:outline-2";
  return (
    <section aria-label="Conversation tools" className="border-b border-border bg-background/85 px-2 py-1.5 backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={pill} aria-expanded={panel === "notes"} aria-controls="conversation-notes" onClick={() => toggle("notes")}>Notes</button>
        <button type="button" className={pill} aria-expanded={panel === "background"} aria-controls="conversation-background" onClick={() => toggle("background")}>Background</button>
        {kind === "group" && <button type="button" className={pill} aria-expanded={panel === "group"} aria-controls="conversation-group" onClick={() => toggle("group")}>Group</button>}
      </div>
      {panel === "notes" && (
        <div id="conversation-notes" className="mt-1 max-h-[45dvh] overflow-y-auto">
          <InboxNotes userId={userId} />
        </div>
      )}
      {panel === "background" && (
        <div id="conversation-background" className="mt-2 grid gap-2 pb-1 text-xs">
          <p className="text-muted-foreground">Only you see this. JPG, PNG or GIF, under 2 MB (GIFs: up to 512 px and 16 frames). Pictures are safety-checked before they are used.</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className={`${pill} cursor-pointer ${busy ? "opacity-50" : ""}`}>
              {choose.isPending ? "Checking…" : hasBackground ? "Change picture" : "Choose picture"}
              <input
                type="file"
                className="sr-only"
                aria-label="Choose chat background"
                accept={CHAT_BACKGROUND_ACCEPT}
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) choose.mutate(file);
                }}
              />
            </label>
            {hasBackground && (
              <button type="button" className={pill} disabled={busy} onClick={() => reset.mutate()}>
                {reset.isPending ? "Removing…" : "Reset background"}
              </button>
            )}
          </div>
          {status && <p role="status">{status}</p>}
          {choose.error && <p role="alert">{choose.error.message}</p>}
          {reset.error && <p role="alert">{reset.error.message}</p>}
          {background.error && <p role="alert">Could not load your background.</p>}
        </div>
      )}
      {panel === "group" && kind === "group" && <GroupPanel chatId={chatId} userId={userId} pill={pill} />}
    </section>
  );
}

/** Group picture and moderator controls. The server re-checks every permission. */
function GroupPanel({ chatId, userId, pill }: { chatId: string; userId: string; pill: string }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const accessKey = ["group-access", chatId];
  const access = useQuery({ queryKey: accessKey, queryFn: () => getGroupAccess({ data: { chatId } }), retry: false });
  const changed = (message: string) => {
    setStatus(message);
    void qc.invalidateQueries({ queryKey: ["group-pictures"] });
    void qc.invalidateQueries({ queryKey: accessKey });
  };
  const choose = useMutation({
    mutationFn: async (file: File) => {
      const problem = checkBackgroundFile(file);
      if (problem) throw new Error(problem);
      const photoPath = chatBackgroundPath(userId, file.type);
      const uploaded = await supabase.storage.from(GROUP_PICTURE_BUCKET).upload(photoPath, file, { contentType: file.type });
      if (uploaded.error) throw new Error("Could not upload this picture.");
      return setGroupPicture({ data: { chatId, photoPath } });
    },
    onMutate: () => setStatus(""),
    onSuccess: () => changed("Group picture updated."),
  });
  const clear = useMutation({
    mutationFn: () => clearGroupPicture({ data: { chatId } }),
    onMutate: () => setStatus(""),
    onSuccess: () => changed("Group picture removed."),
  });
  const moderator = useMutation({
    mutationFn: (input: { userId: string; moderator: boolean }) => setGroupModerator({ data: { chatId, ...input } }),
    onMutate: () => setStatus(""),
    onSuccess: () => changed("Roles updated."),
  });
  const permissions = useMutation({
    mutationFn: (membersCanChangePicture: boolean) => setGroupPermissions({ data: { chatId, membersCanChangePicture } }),
    onMutate: () => setStatus(""),
    onSuccess: () => changed("Permissions updated."),
  });
  const busy = choose.isPending || clear.isPending || moderator.isPending || permissions.isPending;
  const data = access.data;
  const failure = choose.error ?? clear.error ?? moderator.error ?? permissions.error;
  return (
    <div id="conversation-group" className="mt-2 grid gap-2 pb-1 text-xs">
      {access.isPending && <p>Loading group settings…</p>}
      {access.error && <p role="alert">Could not load group settings.</p>}
      {data && (
        <>
          <p className="text-muted-foreground">
            Your role: {data.role === "owner" ? "creator" : data.role}.{" "}
            {data.canChangePicture ? "You can change the group picture." : "Only the creator and moderators can change the group picture."}
          </p>
          {data.canChangePicture && (
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${pill} cursor-pointer ${busy ? "opacity-50" : ""}`}>
                {choose.isPending ? "Checking…" : "Change group picture"}
                <input
                  type="file"
                  className="sr-only"
                  aria-label="Choose group picture"
                  accept={CHAT_BACKGROUND_ACCEPT}
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) choose.mutate(file);
                  }}
                />
              </label>
              <button type="button" className={pill} disabled={busy} onClick={() => clear.mutate()}>Remove group picture</button>
            </div>
          )}
          {data.canManageRoles && (
            <>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={data.membersCanChangePicture}
                  disabled={busy}
                  onChange={(event) => permissions.mutate(event.target.checked)}
                />
                Members can change the group picture
              </label>
              <ul aria-label="Group members" className="grid gap-1">
                {data.members.filter((member) => member.id !== userId).map((member) => (
                  <li key={member.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">@{member.username}{member.role === "moderator" ? " · moderator" : ""}</span>
                    {member.role !== "owner" && (
                      <button
                        type="button"
                        className={pill}
                        disabled={busy}
                        onClick={() => moderator.mutate({ userId: member.id, moderator: member.role !== "moderator" })}
                      >
                        {member.role === "moderator" ? `Remove moderator @${member.username}` : `Make @${member.username} a moderator`}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {status && <p role="status">{status}</p>}
      {failure && <p role="alert">{failure.message}</p>}
    </div>
  );
}
