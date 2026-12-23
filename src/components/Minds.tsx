import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { answerThenNow, argueTake, getTakes, getThenNow, postTake, removeMind, settleTake } from "@/lib/minds.functions";
import { reportContent } from "@/lib/posts.functions";
import { lasted, type Person, type Take } from "@/lib/minds";

const field = "w-full resize-none rounded-xl border-0 bg-white p-3 text-base text-black placeholder:text-black/55";
const linkButton = "min-h-9 text-xs underline disabled:opacity-40";
const ink = "min-h-11 rounded-full bg-black px-5 text-xs font-bold tracking-wider text-white disabled:opacity-40";
const line = "min-h-11 rounded-full border-2 border-black px-5 text-xs font-bold tracking-wider disabled:opacity-40";
// Text on these is always black.
const COLORS = ["#ff4f9a", "#c6ff1a", "#22d3ff", "#ff7a1a", "#a98bff"];
const showError = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

function Byline({ person, note }: { person: Person; note: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs">
      <ProfileAvatar src={person.avatar_url} name={person.display_name || person.username} className="size-7 text-foreground" />
      <Link to="/u/$username" params={{ username: person.username }} className="truncate font-bold">@{person.username}</Link>
      <span className="shrink-0 opacity-75">{note}</span>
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
    <section aria-label="Then vs. now" className="mt-6 rounded-3xl bg-white p-5 text-black">
      <p className="text-xs opacity-75">You posted this {lasted(old.created_at)} ago. Still true?</p>
      <p className="mt-2 line-clamp-5 break-words font-display text-3xl font-extrabold leading-none">{old.caption}</p>
      {changing ? (
        <form className="mt-4 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer.mutate({ postId: old.post_id, now: text.trim() }); }}>
          <textarea aria-label="What do you think now?" autoFocus rows={2} maxLength={160} placeholder="What do you think now?" value={text} onChange={(e) => setText(e.target.value)} className={`${field} ring-2 ring-black`} />
          <div className="flex gap-2">
            <button type="submit" disabled={answer.isPending || !text.trim()} className={ink}>{answer.isPending ? "CHECKING…" : "SHOW BOTH"}</button>
            <button type="button" disabled={answer.isPending} onClick={() => setChanging(false)} className={line}>BACK</button>
          </div>
        </form>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={answer.isPending} onClick={() => answer.mutate({ postId: old.post_id, now: null })} className={`${ink} px-3`}>WON'T CHANGE</button>
          <button type="button" disabled={answer.isPending} onClick={() => setChanging(true)} className="min-h-11 rounded-full bg-[#c6ff1a] px-3 text-xs font-bold tracking-wider disabled:opacity-40">I CHANGED</button>
        </div>
      )}
      <p className="mt-3 text-xs opacity-75">Your answer shows on your profile next to the old post.</p>
    </section>
  );
}

export function TakeCard({ take, userId, color = COLORS[0]! }: { take: Take; userId: string; color?: string }) {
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
    <article className="overflow-hidden rounded-3xl p-5 text-black" style={{ background: color }}>
      <Byline person={take.author} note={`${lasted(take.created_at)} ago`} />
      <h3 className={`mt-4 break-words font-display font-extrabold leading-[1.05] ${take.body.length > 80 ? "text-2xl" : "text-4xl"} ${take.changed ? "line-through decoration-4" : ""}`}>{take.body}</h3>
      {settled && <p className={`wc-mind-stamp mt-5 w-fit -rotate-3 rounded-lg border-4 border-black px-3 py-1 font-display text-2xl font-extrabold leading-tight ${take.changed ? "bg-black" : ""}`} style={take.changed ? { color } : undefined}>{take.changed ? "MIND CHANGED" : "WON'T CHANGE"}</p>}
      {take.arguments.length > 0 && (
        <ul className="mt-5 grid gap-2">
          {take.arguments.map((a) => {
            const won = a.id === take.winning_argument;
            return (
              <li key={a.id} className={`rounded-2xl p-4 ${won ? "bg-white" : "bg-black text-white"}`}>
                <Byline person={a.author} note={won ? "won this one" : `${lasted(a.created_at)} ago`} />
                <p className="mt-2 break-words text-base">{a.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {mine && !settled && <button type="button" disabled={busy} onClick={() => settle.mutate(a.id)} className="min-h-11 rounded-full px-5 text-xs font-bold tracking-wider text-black disabled:opacity-40" style={{ background: color }}>YOU CHANGED MY MIND</button>}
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
          <button type="submit" disabled={argue.isPending || !text.trim()} className={`${ink} h-12 shrink-0`}>{argue.isPending ? "…" : "SEND"}</button>
        </form>
      )}
      {!mine && !settled && tries >= 2 && <p className="mt-4 text-sm">You've used both tries. Now it's up to @{take.author.username}.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {mine && !settled && <button type="button" disabled={busy} onClick={() => settle.mutate(null)} className={line}>I WON'T CHANGE</button>}
        {mine && <button type="button" disabled={busy} onClick={() => remove.mutate({ kind: "take", id: take.id })} className={linkButton}>Delete</button>}
        {!mine && <button type="button" onClick={() => setReporting({ profileId: take.author.id, quote: take.body })} className={linkButton}>Report take</button>}
      </div>
      {reporting && (
        <form className="mt-3 grid gap-2 border-t-2 border-black/25 pt-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) report.mutate({ profileId: reporting.profileId, reason: `${reason.trim()} (about: "${reporting.quote}")` }); }}>
          <input aria-label="What's wrong with it?" autoFocus maxLength={180} placeholder="What's wrong with it?" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
          <div className="flex gap-2">
            <button type="submit" disabled={report.isPending || !reason.trim()} className={ink}>SEND REPORT</button>
            <button type="button" onClick={() => setReporting(null)} className={line}>CANCEL</button>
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
  const all = takes.data ?? [];
  return (
    <section aria-label="Change my mind" className="mt-6">
      <form className="grid gap-3 rounded-3xl bg-[#ffe600] p-5 text-black" onSubmit={(e) => { e.preventDefault(); if (text.trim()) post.mutate(text.trim()); }}>
        <textarea aria-label="Your take" rows={3} maxLength={160} placeholder="Say something you believe" value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-none border-0 bg-transparent p-0 font-display text-2xl font-extrabold leading-tight outline-none placeholder:text-black/60" />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs tabular-nums">{text.length}/160</span>
          <button type="submit" disabled={post.isPending || !text.trim()} className={ink}>{post.isPending ? "CHECKING…" : "CHANGE MY MIND"}</button>
        </div>
      </form>
      {takes.isPending && <p className="mt-6 text-sm text-muted-foreground">Loading takes…</p>}
      {takes.isError && <p role="alert" className="mt-6 text-sm">Couldn't load takes. Try again in a moment.</p>}
      {takes.data?.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No takes yet. Yours can be the first.</p>}
      {/* Counted from the oldest, so a take keeps its color when a new one lands on top. */}
      <div className="mt-4 grid gap-4">{all.map((t, i) => <TakeCard key={t.id} take={t} userId={userId} color={COLORS[(all.length - 1 - i) % COLORS.length]!} />)}</div>
    </section>
  );
}
