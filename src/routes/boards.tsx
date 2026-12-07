import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PostCard } from "@/components/PostCard";
import { boardsKey, useBoards } from "@/components/SaveToBoard";
import { supabase } from "@/integrations/supabase/client";
import { getBoardPosts } from "@/lib/boards.functions";
import { useUser } from "@/lib/session";

export const Route = createFileRoute("/boards")({
  head: () => ({
    meta: [
      { title: "Boards — WONTCHANGE" },
      { name: "description", content: "Your saved posts, sorted into boards." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Boards,
  errorComponent: ({ error }: ErrorComponentProps) => <main className="p-10 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Something went wrong."}</main>,
  notFoundComponent: () => <main className="p-10">Not found</main>,
});

export function BoardsView({ signedIn }: { signedIn: boolean }) {
  const qc = useQueryClient();
  const boards = useBoards(signedIn);
  const [picked, setPicked] = useState<string | null>(null);
  const current = boards.data?.find((b) => b.id === picked) ?? boards.data?.[0];
  const posts = useQuery({
    queryKey: ["board-posts", current?.id],
    enabled: Boolean(current),
    retry: false,
    queryFn: () => getBoardPosts({ data: { boardId: current!.id } }),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const r = await supabase.rpc("wc65_delete_board", { p_board: current!.id });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => { setPicked(null); void qc.invalidateQueries({ queryKey: boardsKey }); },
  });
  if (!signedIn) {
    return <p className="mt-6 text-sm">Sign in to save posts into boards. <Link to="/auth" className="underline">Sign in</Link></p>;
  }
  return (
    <div className="mt-6">
      {boards.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
      {boards.error && <p role="alert" className="text-sm">Could not load your boards.</p>}
      {boards.data && boards.data.length === 0 && <p className="text-sm text-muted-foreground">No boards yet. Tap SAVE on any post to start one.</p>}
      {boards.data && boards.data.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Your boards">
            {boards.data.map((b) => (
              <button key={b.id} type="button" aria-pressed={current?.id === b.id} onClick={() => setPicked(b.id)} className={`rounded-full border border-border px-3 py-1 text-xs font-semibold ${current?.id === b.id ? "bg-primary text-primary-foreground" : ""}`}>{b.name}</button>
            ))}
          </div>
          {posts.isPending && current && <p className="mt-4 text-sm text-muted-foreground">Loading posts…</p>}
          {posts.error && <p role="alert" className="mt-4 text-sm">Couldn't load this board.</p>}
          {posts.data && posts.data.length === 0 && <p className="mt-4 text-sm text-muted-foreground">This board is empty.</p>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posts.data?.map((p, i) => <PostCard key={p.id} post={p} eager={i < 3} />)}
          </div>
          <button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className="mt-8 text-xs underline">Delete this board</button>
          {remove.error && <p role="alert" className="mt-2 text-sm">{remove.error.message}</p>}
        </>
      )}
    </div>
  );
}

function Boards() {
  const { user, ready } = useUser();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-extrabold tracking-tight">Boards</h1>
      <p className="mt-1 text-sm text-muted-foreground">Posts you've saved, sorted your way. Only you can see your boards.</p>
      {ready && <BoardsView signedIn={Boolean(user)} />}
    </main>
  );
}
