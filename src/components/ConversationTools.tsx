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
import { createEvent } from "@/lib/group-events.functions";
import { DeleteGroup } from "@/components/DeleteGroup";
import { StickersPanel } from "@/components/Stickers";
import { DoodleBoard } from "@/components/DoodleBoard";
import { QuotesPanel } from "@/components/QuoteWall";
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
export function ConversationTools({ chatId, userId, kind, title }: { chatId: string; userId: string; kind?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"background" | "group" | "polls" | "events" | "quotes" | "doodle">("background");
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
  const segment = (id: "background" | "group" | "polls" | "events" | "quotes" | "doodle", label: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={panel === id}
      aria-controls={`conversation-${id}`}
      onClick={() => setPanel(id)}
      className={`flex-1 rounded-full px-2 py-1.5 sm:px-3 text-xs font-semibold focus-visible:outline focus-visible:outline-2 ${panel === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}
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
      {kind === "group" && <NextEventBanner chatId={chatId} />}
      {open && (
        <div id="conversation-settings" className="mt-2 grid gap-3 rounded-xl border border-border bg-card/90 p-3">
          <div className="flex overflow-x-auto rounded-full bg-muted p-1" role="group" aria-label="Settings sections">
            {segment("background", "Background")}
            {kind === "group" && segment("group", "Group")}
            {kind === "group" && segment("polls", "Polls")}
            {kind === "group" && segment("events", "Events")}
            {kind === "group" && segment("quotes", "Quotes")}
            {kind === "group" && segment("doodle", "Doodle")}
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
          {panel === "group" && kind === "group" && <div className="grid gap-3 text-xs"><GroupPanel chatId={chatId} userId={userId} pill={pill} title={title} /><StickersPanel chatId={chatId} userId={userId} pill={pill} /></div>}
          {panel === "polls" && kind === "group" && <PollsPanel chatId={chatId} userId={userId} pill={pill} />}
          {panel === "quotes" && kind === "group" && <QuotesPanel chatId={chatId} userId={userId} canManage={canChange} />}
          {panel === "doodle" && kind === "group" && <DoodleBoard key={chatId} chatId={chatId} userId={userId} canClear={canChange} pill={pill} />}
          {panel === "events" && kind === "group" && <EventsPanel chatId={chatId} userId={userId} pill={pill} />}
        </div>
      )}
    </section>
  );
}

/** Group picture and moderator controls. The server re-checks every permission. */
function GroupPanel({ chatId, userId, pill, title }: { chatId: string; userId: string; pill: string; title?: string | undefined }) {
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
      <OwnerGroupTools chatId={chatId} pill={pill} />
      {data?.role === "owner" && title && <DeleteGroup chatId={chatId} title={title} pill={pill} />}
    </div>
  );
}

type GroupPeople = { people: { id: string; username: string; creator: boolean }[]; banned: { id: string; username: string }[] };

/** Only the app's owner sees this, and only in groups they're in. The database checks every tap. */
export function OwnerGroupTools({ chatId, pill }: { chatId: string; pill: string }) {
  const qc = useQueryClient();
  const key = ["owner-group", chatId];
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await (supabase as any).rpc(name, { p_chat: chatId, ...args });
    if (error) throw new Error(error.message || "That didn't work. Try again.");
    return data;
  };
  const list = useQuery({ queryKey: key, queryFn: async () => ((await rpc("wc88_group_people", {})) ?? null) as GroupPeople | null, retry: false });
  const work = useMutation({
    mutationFn: async ({ name, args, done }: { name: string; args: Record<string, unknown>; done: string }) => { await rpc(name, args); return done; },
    onMutate: () => setMessage(""),
    onSuccess: (done) => {
      setMessage(done); setPicked(null);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["group-access", chatId] });
    },
  });
  if (!list.data?.people) return null;
  const { people, banned } = list.data;
  const remove = (p: { id: string; username: string }, ban: boolean) => work.mutate({ name: "wc88_group_remove", args: { p_user: p.id, p_ban: ban }, done: `@${p.username} was ${ban ? "banned" : "kicked"}.` });
  return (
    <section aria-label="Owner controls" className="mt-2 grid gap-2 border-t border-border pt-3">
      <h3 className="text-sm font-bold">Owner controls</h3>
      <ul className="grid gap-1">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 truncate">@{p.username}{p.creator && " · creator"}</span>
            {picked === p.id ? (
              <span className="flex flex-wrap gap-2">
                <button type="button" className={`${pill} bg-[#c8102e] text-white`} disabled={work.isPending} onClick={() => remove(p, false)}>Kick</button>
                <button type="button" className={`${pill} bg-[#c8102e] text-white`} disabled={work.isPending} onClick={() => remove(p, true)}>Ban</button>
                <button type="button" className={pill} onClick={() => setPicked(null)}>Cancel</button>
              </span>
            ) : <button type="button" aria-label={`Kick or ban @${p.username}`} className={pill} onClick={() => setPicked(p.id)}>Kick or ban</button>}
            {picked === p.id && <span className="w-full text-muted-foreground">Somebody you kick can be invited back. Somebody you ban can't.{p.creator && " You'll run this group instead of them."}</span>}
          </li>
        ))}
      </ul>
      {!people.length && <p className="text-muted-foreground">Nobody else is in this group.</p>}
      {banned.length > 0 && <>
        <h4 className="font-bold">Banned</h4>
        <ul className="grid gap-1">
          {banned.map((p) => <li key={p.id} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate">@{p.username}</span><button type="button" aria-label={`Unban @${p.username}`} className={pill} disabled={work.isPending} onClick={() => work.mutate({ name: "wc88_group_unban", args: { p_user: p.id }, done: `@${p.username} can be invited again.` })}>Unban</button></li>)}
        </ul>
      </>}
      {message && <p role="status">{message}</p>}
      {work.error && <p role="alert">{work.error.message}</p>}
    </section>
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

type EventRow = { id: string; creator_id: string | null; title: string; place: string | null; starts_at: string; cancelled_at: string | null };
type RsvpRow = { event_id: string; user_id: string; status: "going" | "maybe" | "no" };

const eventsKey = (chatId: string) => ["group-events", chatId];

/** Upcoming (not cancelled) events and everyone's answers, read through member-only policies. */
function useEvents(chatId: string, refetchInterval?: number) {
  return useQuery({
    queryKey: eventsKey(chatId),
    retry: false,
    staleTime: 30_000,
    refetchInterval,
    queryFn: async () => {
      const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const e = await supabase.from("wc65_events").select("id,creator_id,title,place,starts_at,cancelled_at").eq("chat_id", chatId).gte("starts_at", since).order("starts_at").limit(10);
      if (e.error) throw new Error("Could not load events.");
      const rows = ((e.data ?? []) as EventRow[]).filter((x) => !x.cancelled_at);
      if (!rows.length) return { rows, rsvps: [] as RsvpRow[] };
      const r = await supabase.from("wc65_event_rsvps").select("event_id,user_id,status").in("event_id", rows.map((x) => x.id));
      if (r.error) throw new Error("Could not load events.");
      return { rows, rsvps: (r.data ?? []) as RsvpRow[] };
    },
  });
}

export const formatEventTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A one-line reminder of the next event, shown above the thread without opening settings. */
export function NextEventBanner({ chatId }: { chatId: string }) {
  const events = useEvents(chatId);
  const next = events.data?.rows.find((e) => new Date(e.starts_at).getTime() >= Date.now() - 3_600_000);
  if (!next) return null;
  const going = events.data?.rsvps.filter((r) => r.event_id === next.id && r.status === "going").length ?? 0;
  return (
    <p aria-label="Next event" className="mt-2 truncate rounded-lg border border-border bg-card/90 px-3 py-1.5 text-xs">
      <span aria-hidden="true">📅 </span>
      <strong>{next.title}</strong> · {formatEventTime(next.starts_at)}{next.place ? ` · ${next.place}` : ""} · {going} going
    </p>
  );
}

/** Group events: pick a time and place, then everyone answers going / maybe / can't. */
export function EventsPanel({ chatId, userId, pill }: { chatId: string; userId: string; pill: string }) {
  const qc = useQueryClient();
  const events = useEvents(chatId, 20_000);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [when, setWhen] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: eventsKey(chatId) });
  const create = useMutation({
    mutationFn: () => {
      const date = new Date(when);
      if (!when || Number.isNaN(date.getTime())) throw new Error("Pick a date and time.");
      return createEvent({ data: { chatId, title, place: place.trim() || undefined, startsAt: date.toISOString() } });
    },
    onSuccess: () => { setAdding(false); setTitle(""); setPlace(""); setWhen(""); void refresh(); },
  });
  const answer = useMutation({
    mutationFn: async (v: { event: string; status: "going" | "maybe" | "no" | null }) => {
      const r = await supabase.rpc("wc65_rsvp", { p_event: v.event, p_status: v.status });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void refresh(),
  });
  const cancel = useMutation({
    mutationFn: async (event: string) => {
      const r = await supabase.rpc("wc65_cancel_event", { p_event: event });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => void refresh(),
  });
  const busy = create.isPending || answer.isPending || cancel.isPending;
  const failure = create.error ?? answer.error ?? cancel.error;
  return (
    <div id="conversation-events" className="grid gap-2 text-xs">
      {!adding && <button type="button" className={`${pill} justify-self-start`} onClick={() => setAdding(true)}>New event</button>}
      {adding && (
        <form className="grid gap-2 rounded-lg border border-border p-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <input aria-label="Event title" className="rounded border border-border bg-background px-2 py-1" maxLength={80} placeholder="What's happening?" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input aria-label="Event place" className="rounded border border-border bg-background px-2 py-1" maxLength={80} placeholder="Where? (optional)" value={place} onChange={(e) => setPlace(e.target.value)} />
          <input aria-label="Event date and time" type="datetime-local" className="rounded border border-border bg-background px-2 py-1" value={when} onChange={(e) => setWhen(e.target.value)} />
          <div className="flex gap-2">
            <button type="submit" className={pill} disabled={busy || !title.trim() || !when}>{create.isPending ? "Checking…" : "Post event"}</button>
            <button type="button" className={pill} disabled={busy} onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
      {events.error && <p role="alert">Could not load events.</p>}
      {events.data && events.data.rows.length === 0 && !adding && <p className="text-muted-foreground">No upcoming events.</p>}
      {events.data?.rows.map((ev) => {
        const mine = events.data.rsvps.find((r) => r.event_id === ev.id && r.user_id === userId)?.status ?? null;
        const count = (s: string) => events.data.rsvps.filter((r) => r.event_id === ev.id && r.status === s).length;
        return (
          <article key={ev.id} aria-label={`Event: ${ev.title}`} className="grid gap-1 rounded-lg border border-border p-2">
            <p className="font-semibold">{ev.title}</p>
            <p className="text-muted-foreground">{formatEventTime(ev.starts_at)}{ev.place ? ` · ${ev.place}` : ""}</p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Your answer">
              {(["going", "maybe", "no"] as const).map((s) => (
                <button key={s} type="button" aria-pressed={mine === s} disabled={busy} className={`${pill} ${mine === s ? "bg-primary text-primary-foreground" : ""}`} onClick={() => answer.mutate({ event: ev.id, status: mine === s ? null : s })}>
                  {s === "going" ? "Going" : s === "maybe" ? "Maybe" : "Can't go"}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>{count("going")} going · {count("maybe")} maybe · {count("no")} can't</span>
              <button type="button" className="underline" disabled={busy} onClick={() => cancel.mutate(ev.id)}>Cancel event</button>
            </div>
          </article>
        );
      })}
      {failure && <p role="alert">{failure.message}</p>}
    </div>
  );
}
