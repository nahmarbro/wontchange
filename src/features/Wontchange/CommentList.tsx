// Comments with real usernames + profile pictures (fixes "@7cc1e2f7" showing instead of names).
import { useEffect, useState } from "react";
import { supabase, TABLES, COLS } from "./config";
import { StaffName } from "./staff";

type Row = { id: string; userId: string; body: string; created: string;
  username: string; avatar: string | null };

export function CommentList({ postId, canModerate = false }: { postId: string; canModerate?: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [text, setText] = useState("");
  const [me, setMe] = useState("");

  const load = async () => {
    const { data: comments } = await supabase.from(TABLES.comments).select("*")
      .eq(COLS.commentPost, postId).order(COLS.commentCreated, { ascending: true });
    const list = (comments ?? []) as Record<string, any>[];
    const ids = [...new Set(list.map((c) => c[COLS.commentUser]))];
    const { data: profiles } = ids.length
      ? await supabase.from(TABLES.profiles).select("*").in(COLS.profileId, ids)
      : { data: [] as any[] };
    const byId = Object.fromEntries((profiles ?? []).map((p: any) => [p[COLS.profileId], p]));
    setRows(list.map((c) => {
      const p = byId[c[COLS.commentUser]] ?? {};
      return { id: c[COLS.commentId], userId: c[COLS.commentUser], body: c[COLS.commentBody],
        created: c[COLS.commentCreated],
        username: p[COLS.username] || p[COLS.displayName] || "member",
        avatar: p[COLS.avatar] || null };
    }));
  };

  useEffect(() => { void load(); supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? "")); }, [postId]);

  const post = async () => {
    if (!text.trim() || !me) return;
    await supabase.from(TABLES.comments).insert({ [COLS.commentPost]: postId, [COLS.commentUser]: me, [COLS.commentBody]: text.trim() });
    setText(""); await load();
  };
  const remove = async (id: string) => { await supabase.from(TABLES.comments).delete().eq(COLS.commentId, id); await load(); };

  return (
    <div className="wc-panel">
      <strong>COMMENTS ({rows.length})</strong>
      {rows.map((r) => (
        <div key={r.id} className="wc-comment">
          {r.avatar ? <img className="wc-avatar" src={r.avatar} alt="" /> : <div className="wc-avatar" />}
          <div className="wc-comment-body">
            <StaffName userId={r.userId} name={`@${r.username}`} />{" "}
            <span>{r.body}</span>
            <div className="wc-muted">{new Date(r.created).toLocaleString()}</div>
          </div>
          {(canModerate || r.userId === me) && <button className="wc-btn" onClick={() => remove(r.id)}>Delete</button>}
        </div>
      ))}
      <div className="wc-row">
        <input className="wc-input" placeholder="Add a comment..." value={text} onChange={(e) => setText(e.target.value)} />
        <button className="wc-btn primary" onClick={post}>Post</button>
      </div>
    </div>
  );
}

