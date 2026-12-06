import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getOwnInboxNote, publishInboxNote, deleteOwnInboxNote } from "@/lib/notes.functions";
import { NOTE_MAX_LENGTH, isNoteActive } from "@/lib/notes-model";
import { Button } from "@/components/ui/button";

export function InboxNotes({userId}: {userId:string}) {
  const [draft,setDraft] = useState("");
  const [editing,setEditing] = useState(false);
  const qc = useQueryClient();
  const key = ["inbox-note",userId];
  const note = useQuery({queryKey:key,queryFn:()=>getOwnInboxNote(),refetchInterval:15000});
  const publish = useMutation({
    mutationFn:()=>publishInboxNote({data:{text:draft,audience:"self"}}),
    onSuccess:()=>{setDraft("");setEditing(false);void qc.invalidateQueries({queryKey:key});},
  });
  const remove = useMutation({
    mutationFn:()=>deleteOwnInboxNote(),
    onSuccess:()=>{void qc.invalidateQueries({queryKey:key});},
  });
  return <section aria-label="Inbox notes" className="mb-4 rounded-lg border border-border bg-card p-3">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">NOTES</h2>
      <Button variant="outline" onClick={()=>setEditing(v=>!v)}>{editing?"Cancel":"+ Your note"}</Button>
    </div>
    {note.isPending ? <p className="text-xs">Loading notes…</p> : note.error ? <p role="alert" className="text-xs">Notes are currently unavailable.</p> : note.data && isNoteActive(note.data.expires_at) ? <p className="mt-2 whitespace-pre-wrap break-words text-sm">{note.data.body}</p> : <p className="mt-2 text-xs text-muted-foreground">No active note.</p>}
    {note.data && isNoteActive(note.data.expires_at) && <Button variant="outline" disabled={remove.isPending || publish.isPending} onClick={()=>remove.mutate()}>{remove.isPending?"Removing…":"Remove note"}</Button>}
    {remove.error && <p role="alert" className="text-xs">{remove.error.message}</p>}
    {editing && <form className="mt-3 grid gap-2" onSubmit={e=>{e.preventDefault();publish.mutate();}}>
      <label htmlFor="inbox-note-body" className="text-xs">Your note · Only you · 24 hours</label>
      <textarea id="inbox-note-body" className="w-full rounded border border-border bg-background p-2 text-sm" maxLength={NOTE_MAX_LENGTH} value={draft} onChange={e=>setDraft(e.target.value)} required />
      <span className="text-xs">{draft.length}/{NOTE_MAX_LENGTH}</span>
      <Button type="submit" disabled={!draft.trim()||publish.isPending||remove.isPending||note.isError}>{publish.isPending?"Saving…":"Save note"}</Button>
      {publish.error && <p role="alert" className="text-xs">{publish.error.message}</p>}
    </form>}
  </section>;
}
