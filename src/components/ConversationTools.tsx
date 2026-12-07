import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

/** The conversation's shared background, drawn behind it for everyone in the chat. */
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

/** Compact, collapsible background and group settings for an open conversation. Notes live on the main inbox only. */
export function ConversationTools({ chatId, userId, kind }: { chatId: string; userId: string; kind?: string }) {
  const [panel, setPanel] = useState<"background" | "group" | null>(null);
  const [status, setStatus] = useState("");
  const qc = useQueryClient();
  const background = useQuery({ queryKey: backgroundKey(chatId), queryFn: () => getChatBackground({ data: { chatId } }), staleTime: 30 * 60_000, retry: false });
  const hasBackground = Boolean(background.data?.url);
  const canChange = background.data?.canChange ?? true;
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
    onSuccess: () => { setStatus("Background saved. Everyone in this chat can see it."); void refresh(); },
  });
  const reset = useMutation({
    mutationFn: () => clearChatBackground({ data: { chatId } }),
    onMutate: () => setStatus(""),
    onSuccess: () => { setStatus("Background removed."); void refresh(); },
  });
  const busy = choose.isPending || reset.isPending;
  const toggle = (next: "background" | "group") => setPanel((current) => (current === next ? null : next));
  const pill = "rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-medium focus-visible:outline focus-visible:outline-2";
  return (
    <section aria-label="Conversation tools" className="border-b border-border bg-background/85 px-2 py-1.5 backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={pill} aria-expanded={panel === "background"} aria-controls="conversation-background" onClick={() => toggle("background")}>Background</button>
        {kind === "group" && <button type="button" className={pill} aria-expanded={panel === "group"} aria-controls="conversation-group" onClick={() => toggle("group")}>Group</button>}
      </div>
      {panel === "background" && (
        <div id="conversation-background" className="mt-2 grid gap-2 pb-1 text-xs">
          <p className="text-muted-foreground">Everyone in this chat sees this background. {canChange ? "" : "Only the group's creator and moderators can change it. "}JPG, PNG or GIF, under 2 MB (GIFs: up to 512 px and 16 frames). Pictures are safety-checked before they are used.</p>
          <div className="flex flex-wrap items-center gap-2">
            {canChange && <label className={`${pill} cursor-pointer ${busy ? "opacity-50" : ""}`}>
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
            </label>}
            {canChange && hasBackground && (
              <button type="button" className={pill} disabled={busy} onClick={() => reset.mutate()}>
                {reset.isPending ? "Removing…" : "Reset background"}
              </button>
            )}
          </div>
          {status && <p role="status">{status}</p>}
          {choose.error && <p role="alert">{choose.error.message}</p>}
          {reset.error && <p role="alert">{reset.error.message}</p>}
          {background.error && <p role="alert">Could not load the background.</p>}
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
          {(data.role === "owner" || data.role === "moderator") && <AddPeople chatId={chatId} pill={pill} />}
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

/** Creator and moderators invite mutual followers into this existing group; each person still has to accept. */
function AddPeople({ chatId, pill }: { chatId: string; pill: string }) {
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const search = useMutation({
    mutationFn: async (text: string) => {
      const found = await supabase.rpc("wc61_search_people", { p_query: text.trim(), p_group: true });
      if (found.error) throw new Error("Could not search people.");
      return (found.data ?? []) as { id: string; username: string }[];
    },
    onMutate: () => setMessage(""),
  });
  const invite = useMutation({
    mutationFn: async (person: { id: string; username: string }) => {
      const sent = await supabase.rpc("wc65_invite_to_group", { p_chat: chatId, p_users: [person.id] });
      if (sent.error) throw new Error(sent.error.message || "Could not send the invitation.");
      return { person, added: Number(sent.data ?? 0) };
    },
    onSuccess: ({ person, added }) =>
      setMessage(added > 0 ? `Invitation sent to @${person.username}. They join when they accept.` : `@${person.username} is already in this group or already invited.`),
  });
  return (
    <div className="grid gap-1" aria-label="Add people">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search.mutate(query);
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-full border border-border bg-background/80 px-3 py-1"
          aria-label="Search mutual followers to add"
          placeholder="Add people (mutual followers)"
          maxLength={24}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" className={pill} disabled={search.isPending}>{search.isPending ? "Searching…" : "Search"}</button>
      </form>
      {search.data && search.data.length === 0 && <p>No mutual followers found.</p>}
      <ul aria-label="People to add" className="grid gap-1">
        {(search.data ?? []).map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-2">
            <span className="truncate">@{person.username}</span>
            <button type="button" className={pill} disabled={invite.isPending} onClick={() => invite.mutate(person)}>Invite @{person.username}</button>
          </li>
        ))}
      </ul>
      {message && <p role="status">{message}</p>}
      {(search.error || invite.error) && <p role="alert">{(search.error ?? invite.error)?.message}</p>}
    </div>
  );
}
