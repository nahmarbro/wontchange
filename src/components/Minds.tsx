import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { smallButton } from "@/components/ProfileMinds";
import { answerThenNow, argueTake, getTakes, getThenNow, postTake, removeMind, settleTake } from "@/lib/minds.functions";
import { reportContent } from "@/lib/posts.functions";
import { lasted, type Person, type Take } from "@/lib/minds";

const field = "w-full resize-none rounded-md border border-border bg-background p-3 text-base";
const linkButton = "text-xs text-muted-foreground underline disabled:opacity-40";
const showError = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

function Byline({ person, note }: { person: Person; note: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs">
      <ProfileAvatar src={person.avatar_url} name={person.display_name || person.username} className="size-7" />
      <Link to="/u/$username" params={{ username: person.username }} className="truncate font-bold">@{person.username}</Link>
      <span className="shrink-0 text-muted-foreground">{note}</span>
    </div>
  );
}

/** Brings back one of your old captions and asks if it still holds. */
export function ThenNowCard({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const prompt = useQuery({ queryKey: ["then-now", userId], queryFn: () => getThenNow(), retry: false, staleTime: 300_000 });
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState("");
  const answer = useMutation({
    mutationFn: (v: { postId: string; now: string | null }) => answerThenNow({ data: v }),
    onSuccess: () => {
      toast.success("Added to your profile.");
      qc.setQueryData(["then-now", userId], null);
      void qc.invalidateQueries({ queryKey: ["profile-minds", userId] });
    },
    onError: showError,
  });
  const old = prompt.data;
  if (!old) return null;
  return (
    <section aria-label="Then vs. now" className="mt-8 rounded-xl bg-primary p-5 text-primary-foreground">
      <p className="text-xs opacity-70">You posted this {lasted(old.created_at)} ago. Still true?</p>
      <p className="mt-2 line-clamp-5 break-words font-display text-xl font-extrabold leading-snug">{old.caption}</p>
      {changing ? (
        <form className="mt-4 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer.mutate({ postId: old.post_id, now: text.trim() }); }}>
          <textarea aria-label="What do you think now?" autoFocus rows={2} maxLength={160} placeholder="What do you think now?" value={text} onChange={(e) => setText(e.target.value)} className={`${field} text-foreground`} />
          <div className="flex gap-2">
            <button type="submit" disabled={answer.isPending || !text.trim()} className={`${smallButton} border-current`}>{answer.isPending ? "CHECKING…" : "SHOW BOTH"}</button>
            <button type="button" disabled={answer.isPending} onClick={() => setChanging(false)} className={`${smallButton} border-current`}>BACK</button>
          </div>
        </form>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={answer.isPending} onClick={() => answer.mutate({ postId: old.post_id, now: null })} className="rounded-full bg-background px-3 py-3 text-xs font-bold tracking-wider text-foreground disabled:opacity-50">WON'T CHANGE</button>
          <button type="button" disabled={answer.isPending} onClick={() => setChanging(true)} className="rounded-full border border-current px-3 py-3 text-xs font-bold tracking-wider disabled:opacity-50">I CHANGED</button>
        </div>
      )}
      <p className="mt-3 text-xs opacity-70">Your answer shows on your profile next to the old post.</p>
    </section>
  );
}

export function TakeCard({ take, userId }: { take: Take; userId: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [reporting, setReporting] = useState<{ profileId: string; quote: string } | null>(null);
  const [reason, setReason] = useState("");
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["takes", userId] }); };
  const argue = useMutation({ mutationFn: (body: string) => argueTake({ data: { takeId: take.id, body } }), onSuccess: () => { setText(""); refresh(); }, onError: showError });
  const settle = useMutation({
    mutationFn: (argumentId: string | null) => settleTake({ data: { takeId: take.id, argumentId } }),
    onSuccess: (_result, argumentId) => { toast.success(argumentId ? "Mind changed. They get the credit." : "You stood by it."); refresh(); },
    onError: showError,
  });
  const remove = useMutation({ mutationFn: (v: { kind: "take" | "argument"; id: string }) => removeMind({ data: v }), onSuccess: refresh, onError: showError });
  const report = useMutation({
    mutationFn: (v: { profileId: string; reason: string }) => reportContent({ data: v }),
    onSuccess: () => { setReporting(null); setReason(""); toast.success("Thanks. A moderator will take a look."); },
    onError: showError,
  });
  const mine = take.author.id === userId;
  const settled = !!take.ended_at;
  const tries = take.arguments.filter((a) => a.author.id === userId).length;
  const busy = settle.isPending || remove.isPending;
  return (
    <article className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <Byline person={take.author} note={`${lasted(take.created_at)} ago`} />
        {settled && <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wider ${take.changed ? "bg-primary text-primary-foreground" : "border border-border"}`}>{take.changed ? "MIND CHANGED" : "WON'T CHANGE"}</span>}
      </div>
      <h3 className={`mt-3 break-words font-display text-xl font-extrabold leading-snug ${take.changed ? "text-muted-foreground line-through" : ""}`}>{take.body}</h3>
      {take.arguments.length > 0 && (
        <ul className="mt-4 grid gap-2">
          {take.arguments.map((a) => {
            const won = a.id === take.winning_argument;
            return (
              <li key={a.id} className={`rounded-lg border p-3 ${won ? "border-primary" : "border-border"}`}>
                <Byline person={a.author} note={won ? "won this one" : `${lasted(a.created_at)} ago`} />
                <p className="mt-2 break-words text-sm">{a.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {mine && !settled && <button type="button" disabled={busy} onClick={() => settle.mutate(a.id)} className={`${smallButton} bg-primary text-primary-foreground`}>YOU CHANGED MY MIND</button>}
                  {(mine || a.author.id === userId) && <button type="button" disabled={busy} onClick={() => remove.mutate({ kind: "argument", id: a.id })} className={linkButton}>Remove</button>}
                  {a.author.id !== userId && <button type="button" onClick={() => setReporting({ profileId: a.author.id, quote: a.body })} className={linkButton}>Report</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!mine && !settled && tries < 2 && (
        <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) argue.mutate(text.trim()); }}>
          <textarea aria-label="Change their mind" rows={1} maxLength={280} placeholder="Change their mind" value={text} onChange={(e) => setText(e.target.value)} className={field} />
          <button type="submit" disabled={argue.isPending || !text.trim()} className="h-12 shrink-0 rounded-md bg-primary px-4 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">{argue.isPending ? "…" : "SEND"}</button>
        </form>
      )}
      {!mine && !settled && tries >= 2 && <p className="mt-4 text-xs text-muted-foreground">You've used both tries. Now it's up to @{take.author.username}.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {mine && !settled && <button type="button" disabled={busy} onClick={() => settle.mutate(null)} className={smallButton}>I WON'T CHANGE</button>}
        {mine && <button type="button" disabled={busy} onClick={() => remove.mutate({ kind: "take", id: take.id })} className={linkButton}>Delete</button>}
        {!mine && <button type="button" onClick={() => setReporting({ profileId: take.author.id, quote: take.body })} className={linkButton}>Report take</button>}
      </div>
      {reporting && (
        <form className="mt-3 grid gap-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) report.mutate({ profileId: reporting.profileId, reason: `${reason.trim()} (about: "${reporting.quote}")` }); }}>
          <input aria-label="What's wrong with it?" autoFocus maxLength={180} placeholder="What's wrong with it?" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
          <div className="flex gap-2">
            <button type="submit" disabled={report.isPending || !reason.trim()} className={smallButton}>SEND REPORT</button>
            <button type="button" onClick={() => setReporting(null)} className={smallButton}>CANCEL</button>
          </div>
        </form>
      )}
    </article>
  );
}

/** Post an opinion and let people try to flip it. */
export function ChangeMyMind({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const takes = useQuery({ queryKey: ["takes", userId], queryFn: () => getTakes(), staleTime: 30_000 });
  const post = useMutation({
    mutationFn: (body: string) => postTake({ data: { body } }),
    onSuccess: () => { setText(""); void qc.invalidateQueries({ queryKey: ["takes", userId] }); },
    onError: showError,
  });
  return (
    <section aria-label="Change my mind" className="mt-8">
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) post.mutate(text.trim()); }}>
        <textarea aria-label="Your take" rows={2} maxLength={160} placeholder="Say something you believe" value={text} onChange={(e) => setText(e.target.value)} className={field} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs tabular-nums text-muted-foreground">{text.length}/160</span>
          <button type="submit" disabled={post.isPending || !text.trim()} className="bg-primary px-5 py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">{post.isPending ? "CHECKING…" : "CHANGE MY MIND"}</button>
        </div>
      </form>
      {takes.isPending && <p className="mt-6 text-sm text-muted-foreground">Loading takes…</p>}
      {takes.isError && <p role="alert" className="mt-6 text-sm">Couldn't load takes. Try again in a moment.</p>}
      {takes.data?.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No takes yet. Yours can be the first.</p>}
      <div className="mt-6 grid gap-4">{(takes.data ?? []).map((t) => <TakeCard key={t.id} take={t} userId={userId} />)}</div>
    </section>
  );
}
