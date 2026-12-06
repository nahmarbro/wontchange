import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { deleteOwnInboxNote, getContactInboxNotes, getOwnInboxNote, publishInboxNote } from "@/lib/notes.functions";
import { isNoteActive, NOTE_MAX_LENGTH, type NoteDraft } from "@/lib/notes-model";

const emojis = [
  { value: "✨", label: "Sparkles" },
  { value: "🖤", label: "Black heart" },
  { value: "🎵", label: "Music note" },
  { value: "😂", label: "Laughing face" },
  { value: "🔥", label: "Fire" },
  { value: "👀", label: "Eyes" },
];

export function InboxNotes({ userId }: { userId: string }) {
  const [draft, setDraft] = useState("");
  const [audience, setAudience] = useState<NoteDraft["audience"]>("self");
  const [editing, setEditing] = useState(false);
  const [now, setNow] = useState(Date.now);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const qc = useQueryClient();
  const key = ["inbox-note", userId];
  const note = useQuery({ queryKey: key, queryFn: () => getOwnInboxNote(), refetchInterval: 15_000 });
  const shared = useQuery({ queryKey: ["shared-inbox-notes", userId], queryFn: () => getContactInboxNotes(), refetchInterval: 15_000 });
  const publish = useMutation({
    mutationFn: () => publishInboxNote({ data: { text: draft, audience } }),
    onSuccess: () => {
      setDraft("");
      setEditing(false);
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteOwnInboxNote(),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); },
  });

  useEffect(() => {
    const after = [
      note.data?.expires_at,
      ...(shared.data ?? []).map(({ expires_at }) => expires_at),
    ].filter((expiry): expiry is string => !!expiry && isNoteActive(expiry, now));
    if (!after.length) return;
    const nextExpiry = Math.min(...after.map(Date.parse));
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [note.data, shared.data, now]);

  const currentNote = note.data && isNoteActive(note.data.expires_at, Math.max(now, Date.now())) ? note.data : null;

  function addEmoji(value: string) {
    const input = textarea.current;
    if (!input) return;
    const { selectionStart, selectionEnd } = input;
    const next = draft.slice(0, selectionStart) + value + draft.slice(selectionEnd);
    if (next.length > NOTE_MAX_LENGTH) return;
    setDraft(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(selectionStart + value.length, selectionStart + value.length);
    });
  }

  return (
    <section aria-label="Inbox notes" className="mb-4 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">NOTES</h2>
        <Button type="button" variant="outline" onClick={() => {
          publish.reset();
          if (!editing) {
            setDraft(currentNote?.body ?? "");
            setAudience(currentNote?.audience === "contacts" ? "contacts" : "self");
          }
          setEditing(!editing);
        }}>
          {editing ? "Cancel" : currentNote ? "Edit note" : "+ Your note"}
        </Button>
      </div>
      {note.isPending ? <p className="text-xs">Loading notes…</p> : note.error ? (
        <p role="alert" className="text-xs">Notes are currently unavailable.</p>
      ) : currentNote ? (
        <div className="mt-2">
          <p className="whitespace-pre-wrap break-words text-sm">{currentNote.body}</p>
          <p className="text-xs text-muted-foreground">{currentNote.audience === "contacts" ? "Mutual followers" : "Only you"}</p>
        </div>
      ) : <p className="mt-2 text-xs text-muted-foreground">No active note.</p>}
      {currentNote && <Button type="button" variant="outline" disabled={remove.isPending || publish.isPending} onClick={() => remove.mutate()}>
        {remove.isPending ? "Removing…" : "Remove note"}
      </Button>}
      {remove.error && <p role="alert" className="text-xs">{remove.error.message}</p>}
      {shared.error && <p role="alert" className="text-xs">Shared notes unavailable.</p>}
      <div className="mt-3 flex gap-3 overflow-x-auto">
        {shared.data?.filter((item) => isNoteActive(item.expires_at, Math.max(now, Date.now()))).map((item) => (
          <article key={item.user_id} className="min-w-32 max-w-48 shrink-0 rounded-lg border p-2">
            <p className="text-xs font-semibold">@{item.username}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{item.body}</p>
          </article>
        ))}
      </div>
      {editing && (
        <form className="mt-3 grid gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim() || publish.isPending || remove.isPending || note.isError) return;
          publish.mutate();
        }}>
          <label htmlFor="inbox-note-body" className="text-xs">Your note · 24 hours</label>
          <label className="text-xs">
            Audience{" "}
            <select className="rounded border bg-background p-1" value={audience} onChange={(event) => setAudience(event.target.value === "contacts" ? "contacts" : "self")}>
              <option value="self">Only you</option>
              <option value="contacts">Mutual followers</option>
            </select>
          </label>
          <textarea ref={textarea} id="inbox-note-body" className="w-full rounded border border-border bg-background p-2 text-sm" maxLength={NOTE_MAX_LENGTH} value={draft} onChange={(event) => setDraft(event.target.value)} required />
          <div role="group" aria-label="Add an emoji" className="flex flex-wrap gap-1">
            {emojis.map(({ value, label }) => (
              <Button key={value} type="button" variant="ghost" size="icon" aria-label={`Add ${label}`} onClick={() => addEmoji(value)}>
                {value}
              </Button>
            ))}
          </div>
          <span className="text-xs">{draft.length}/{NOTE_MAX_LENGTH}</span>
          <Button type="submit" disabled={!draft.trim() || publish.isPending || remove.isPending || note.isError}>
            {publish.isPending ? "Saving…" : "Save note"}
          </Button>
          {publish.error && <p role="alert" className="text-xs">{publish.error.message}</p>}
        </form>
      )}
    </section>
  );
}
