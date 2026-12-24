import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { deleteGroup } from "@/lib/group-delete.functions";

/** Tells an open Messages page that a chat doesn't exist anymore. */
export const CHAT_GONE = "wc95:chat-gone";

/** Only for whoever runs the group. Typing its name keeps a slipped thumb from deleting everything. */
export function DeleteGroup({ chatId, title, pill }: { chatId: string; title: string; pill: string }) {
  const [open, setOpen] = useState(false), [name, setName] = useState("");
  const same = name.trim() === title.trim();
  const remove = useMutation({
    mutationFn: () => deleteGroup({ data: { chatId, title: name } }),
    onSuccess: () => { toast.success("Group deleted."); window.dispatchEvent(new CustomEvent(CHAT_GONE, { detail: chatId })); },
  });
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-11 w-fit text-xs text-muted-foreground underline">Delete this group for everyone</button>;
  return (
    <form aria-label="Delete group" className="grid gap-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (same && !remove.isPending) remove.mutate(); }}>
      <p>Every message, photo, poll and event in here goes away for everybody. You can't undo it.</p>
      <label className="grid gap-1"><span>Type <strong className="break-words">{title}</strong> to delete it</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="none" className="h-11 rounded-md border border-border bg-background px-3 text-base" /></label>
      <div className="flex gap-2">
        <button type="submit" disabled={!same || remove.isPending} className={`${pill} min-h-10 bg-[#c8102e] text-white disabled:opacity-40`}>{remove.isPending ? "Deleting…" : "Delete for everyone"}</button>
        <button type="button" disabled={remove.isPending} onClick={() => { setOpen(false); setName(""); remove.reset(); }} className={`${pill} min-h-10`}>Cancel</button>
      </div>
      {remove.error && <p role="alert">{remove.error.message}</p>}
    </form>
  );
}
