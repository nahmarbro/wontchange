import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createBoard } from "@/lib/boards.functions";

export type Board = { id: string; name: string };
export const boardsKey = ["boards"] as const;

/** The signed-in user's boards, newest first. Only read when a board picker or the Boards page is open. */
export const useBoards = (enabled = true) =>
  useQuery({
    queryKey: boardsKey,
    enabled,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      const r = await supabase.from("wc65_boards").select("id,name").order("created_at", { ascending: false }).limit(20);
      if (r.error) throw new Error("Could not load your boards.");
      return (r.data ?? []) as Board[];
    },
  });

/** "Save" on a post: pick a board (or start a new one) and the post is saved there. Nothing loads until it is opened. */
export function SaveToBoard({ postId, onlyPanel = false }: { postId: string; /** Open, with no button of its own. */ onlyPanel?: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(onlyPanel);
  const [name, setName] = useState("");
  const boards = useBoards(open);
  const savedIn = useQuery({
    queryKey: ["board-saved", postId],
    enabled: open,
    retry: false,
    queryFn: async () => {
      const r = await supabase.from("wc65_board_posts").select("board_id").eq("post_id", postId);
      if (r.error) throw new Error("Could not load your boards.");
      return ((r.data ?? []) as { board_id: string }[]).map((x) => x.board_id);
    },
  });
  const toggle = useMutation({
    mutationFn: async (v: { board: string; on: boolean }) => {
      const r = await supabase.rpc("wc65_board_save", { p_board: v.board, p_post: postId, p_on: v.on });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["board-saved", postId] });
      for (const key of ["public-boards", "public-board"]) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
  const make = useMutation({
    mutationFn: async () => {
      const { id } = await createBoard({ data: { name } });
      const r = await supabase.rpc("wc65_board_save", { p_board: id, p_post: postId, p_on: true });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => {
      setName("");
      void qc.invalidateQueries({ queryKey: ["public-boards"] });
      void qc.invalidateQueries({ queryKey: boardsKey });
      void qc.invalidateQueries({ queryKey: ["board-saved", postId] });
    },
  });
  const busy = toggle.isPending || make.isPending;
  const failure = toggle.error ?? make.error ?? boards.error ?? savedIn.error;
  return (
    <div className="text-xs">
      {!onlyPanel && <button type="button" aria-expanded={open} className="rounded-full border border-border px-3 py-1 font-medium" onClick={() => setOpen(!open)}>
        {open ? "CLOSE" : "SAVE"}
      </button>}
      {open && (
        <div className={onlyPanel ? "grid gap-2" : "mt-2 grid gap-1 rounded-lg border border-border p-2"} role="group" aria-label="Save to a board">
          {boards.data?.map((b) => {
            const on = savedIn.data?.includes(b.id) ?? false;
            return (
              <button key={b.id} type="button" aria-pressed={on} disabled={busy} onClick={() => toggle.mutate({ board: b.id, on: !on })} className={`border border-border text-left ${onlyPanel ? "min-h-10 rounded-lg px-3 text-sm" : "rounded px-2 py-1"}`}>
                {on ? "✓ " : ""}{b.name}
              </button>
            );
          })}
          {boards.data && boards.data.length === 0 && <p className="text-muted-foreground">No boards yet. Start one below.</p>}
          <p className="text-muted-foreground">Everyone can see your boards. You can hide one on the Boards page.</p>
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make.mutate(); }}>
            <input aria-label="New board name" maxLength={40} placeholder="New board…" value={name} onChange={(e) => setName(e.target.value)} className={`min-w-0 flex-1 border border-border bg-background ${onlyPanel ? "min-h-10 rounded-lg px-3 text-base" : "rounded px-2 py-1"}`} />
            <button type="submit" disabled={busy || !name.trim()} className="rounded-full border border-border px-3 py-1 font-medium disabled:opacity-50">{make.isPending ? "Checking…" : "Create"}</button>
          </form>
          {failure && <p role="alert">{failure.message}</p>}
        </div>
      )}
    </div>
  );
}
