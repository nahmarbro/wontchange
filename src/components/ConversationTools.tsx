import { useState } from "react";
import { Settings } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  CHAT_BACKGROUND_ACCEPT,
  CHAT_BACKGROUND_BUCKET,
  chatBackgroundPath,
  checkBackgroundFile,
} from "@/lib/chat-backgrounds";
import { clearChatBackground, getChatBackground, setChatBackground } from "@/lib/chat-backgrounds.functions";
import { createPoll } from "@/lib/group-polls.functions";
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
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"background" | "group" | "polls">("background");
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
  const pill = "rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-medium focus-visible:outline focus-visible:outline-2";
  const segment = (id: "background" | "group" | "polls", label: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={panel === id}
      aria-controls={`conversation-${id}`}
      onClick={() => setPanel(id)}
      className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 ${panel === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}
    >
      {label}
    </button>
  );
  return (
    <section aria-label="Conversation tools" className="border-b border-border bg-background/85 px-3 py-2 backdrop-blur">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-3 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2"
        aria-expanded={open}
        aria-controls="conversation-settings"
        onClick={() => setOpen(!open)}
      >
        <Settings className="size-3.5" aria-hidden="true" />
        Chat settings
      </button>
      {open && (
        <div id="conversation-settings" className="mt-2 grid gap-3 rounded-xl border border-border bg-card/90 p-3">
          <div className="flex gap-1 rounded-full bg-muted p-1" role="group" aria-label="Settings sections">
            {segment("background", "Background")}
            {kind === "group" && segment("group", "Group")}
            {kind === "group" && segment("polls", "Polls")}
          </div>
      {panel === "background" && (
        <div id="conversation-background" className="grid gap-2 text-xs">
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
          {panel === "polls" && kind === "group" && <PollsPanel chatId={chatId} userId={userId} pill={pill} />}
        </div>
      )}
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
    <div id="conversation-group" className="grid gap-2 text-xs">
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

type PollRow = { id: string; creator_id: string | null; question: string; multi: boolean; closed_at: string | null };
type OptionRow = { id: string; poll_id: string; label: string; position: number };
type VoteRow = { option_id: string; user_id: string };

/** Group polls: everything is read through member-only policies and changed through checked database functions. */
export function PollsPanel({ chatId, userId, pill }: { chatId: string; userId: string; pill: string }) {
  const qc = useQueryClient();
  const key = ["group-polls", chatId];
  const [adding, setAdding] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  const polls = useQuery({
    queryKey: key,
    retry: false,
    refetchInterval: 15_000,
    queryFn: async () => {
      const p = await supabase.from("wc65_polls").select("id,creator_id,question,multi,closed_at").eq("chat_id", chatId).order("created_at", { ascending: false }).limit(20);
      if (p.error) throw new Error("Could not load polls.");
      const rows = (p.data ?? []) as PollRow[];
      if (!rows.length) return { rows, opts: [] as OptionRow[], votes: [] as VoteRow[] };
      const ids = rows.map((r) => r.id);
      const [o, v] = await Promise.all([
        supabase.from("wc65_poll_options").select("id,poll_id,label,position").in("poll_id", ids).order("position"),
        supabase.from("wc65_poll_votes").select("option_id,user_id").in("poll_id", ids),
      ]);
      if (o.error || v.error) throw new Error("Could not load polls.");
      return { rows, opts: (o.data ?? []) as OptionRow[], votes: (v.data ?? []) as VoteRow[] };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const create = useMutation({
    mutationFn: () => createPoll({ data: { chatId, question, options: options.map((x) => x.trim()).filter(Boolean), multi } }),
    onSuccess: () => { setAdding(false); setQuestion(""); setOptions(["", ""]); setMulti(false); void refresh(); },
  });
  const vote = useMutation({
    mutationFn: async (v: { option: string; on: boolean }) => {
      const r = await supabase.rpc("wc65_vote", { p_option: v.option, p_on: v.on });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void refresh(),
  });
  const close = useMutation({
    mutationFn: async (poll: string) => {
      const r = await supabase.rpc("wc65_close_poll", { p_poll: poll });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void refresh(),
  });
  const filled = options.map((x) => x.trim()).filter(Boolean).length;
  const busy = create.isPending || vote.isPending || close.isPending;
  const failure = create.error ?? vote.error ?? close.error;
  return (
    <div id="conversation-polls" className="grid gap-2 text-xs">
      {!adding && <button type="button" className={`${pill} justify-self-start`} onClick={() => setAdding(true)}>New poll</button>}
      {adding && (
        <form className="grid gap-2 rounded-lg border border-border p-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <input aria-label="Poll question" className="rounded border border-border bg-background px-2 py-1" maxLength={120} placeholder="Ask the group…" value={question} onChange={(e) => setQuestion(e.target.value)} />
          {options.map((value, i) => (
            <input key={i} aria-label={`Option ${i + 1}`} className="rounded border border-border bg-background px-2 py-1" maxLength={60} placeholder={`Option ${i + 1}`} value={value} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
          <div className="flex flex-wrap items-center gap-2">
            {options.length < 6 && <button type="button" className={pill} onClick={() => setOptions([...options, ""])}>Add option</button>}
            <label className="flex items-center gap-1"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Allow several answers</label>
          </div>
          <div className="flex gap-2">
            <button type="submit" className={pill} disabled={busy || !question.trim() || filled < 2}>{create.isPending ? "Checking…" : "Post poll"}</button>
            <button type="button" className={pill} disabled={busy} onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
      {polls.error && <p role="alert">Could not load polls.</p>}
      {polls.data && polls.data.rows.length === 0 && !adding && <p className="text-muted-foreground">No polls yet.</p>}
      {polls.data?.rows.map((poll) => {
        const opts = polls.data.opts.filter((o) => o.poll_id === poll.id);
        const total = new Set(polls.data.votes.filter((v) => opts.some((o) => o.id === v.option_id)).map((v) => v.user_id)).size;
        const closed = Boolean(poll.closed_at);
        return (
          <article key={poll.id} aria-label={`Poll: ${poll.question}`} className="grid gap-1 rounded-lg border border-border p-2">
            <p className="font-semibold">{poll.question} {closed && <span className="font-normal text-muted-foreground">(closed)</span>}</p>
            {opts.map((o) => {
              const count = polls.data.votes.filter((v) => v.option_id === o.id).length;
              const mine = polls.data.votes.some((v) => v.option_id === o.id && v.user_id === userId);
              const pct = total ? Math.round((count / total) * 100) : 0;
              return (
                <button key={o.id} type="button" aria-pressed={mine} disabled={busy || closed} onClick={() => vote.mutate({ option: o.id, on: !mine })} className="relative overflow-hidden rounded border border-border px-2 py-1 text-left disabled:opacity-70">
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-primary/15" style={{ width: `${pct}%` }} />
                  <span className="relative flex justify-between gap-2"><span>{mine ? "✓ " : ""}{o.label}</span><span>{count} · {pct}%</span></span>
                </button>
              );
            })}
            <div className="flex items-center justify-between text-muted-foreground">
              <span>{total} {total === 1 ? "voter" : "voters"}{poll.multi ? " · several answers allowed" : ""}</span>
              {!closed && <button type="button" className="underline" disabled={busy} onClick={() => close.mutate(poll.id)}>Close poll</button>}
            </div>
          </article>
        );
      })}
      {failure && <p role="alert">{failure.message}</p>}
    </div>
  );
}
