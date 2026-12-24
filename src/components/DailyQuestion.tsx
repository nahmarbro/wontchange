import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { smallButton } from "@/components/ProfileMinds";
import { answerDaily, deleteDailyAnswer, getDailyAnswers } from "@/lib/daily-question.functions";
import { questionFor } from "@/lib/daily-question";
import { reportContent } from "@/lib/posts.functions";

const showError = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

/** Today's question. Everyone else's answers stay hidden until you post yours. */
export function DailyQuestion({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const key = ["daily-question", userId];
  const today = useQuery({ queryKey: key, queryFn: () => getDailyAnswers(), staleTime: 60_000, retry: false });
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const answer = useMutation({
    mutationFn: (v: { day: string; body: string }) => answerDaily({ data: v }),
    onSuccess: () => { setText(""); setOpen(true); void refresh(); },
    onError: (e) => { showError(e); void refresh(); },
  });
  const remove = useMutation({ mutationFn: (id: string) => deleteDailyAnswer({ data: { id } }), onSuccess: () => { setOpen(false); void refresh(); }, onError: showError });
  const report = useMutation({
    mutationFn: (v: { profileId: string; reason: string }) => reportContent({ data: v }),
    onSuccess: () => { setReporting(null); setReason(""); toast.success("Thanks. A moderator will take a look."); },
    onError: showError,
  });
  // The feed should never depend on this loading.
  if (!today.data) return null;
  const { day, count, mine, answers } = today.data;
  const others = count - (mine ? 1 : 0);
  return (
    <section aria-label="Today's question" className="mt-6 rounded-2xl border border-border bg-card p-4">
      <h2 className="break-words font-display text-lg font-extrabold leading-tight sm:text-xl">{questionFor(day)}</h2>
      {!mine && (
        <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer.mutate({ day, body: text.trim() }); }}>
          <textarea aria-label="Your answer" rows={1} maxLength={200} placeholder="Your answer" value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-none rounded-xl border border-border bg-background p-3 text-base" />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{others ? `${others} ${others === 1 ? "answer" : "answers"} hidden until you post yours` : "Be the first to answer"}</p>
            <button type="submit" disabled={answer.isPending || !text.trim()} className="min-h-11 shrink-0 rounded-full bg-primary px-6 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">{answer.isPending ? "CHECKING…" : "ANSWER"}</button>
          </div>
        </form>
      )}
      {mine && (
        <>
          <p className="mt-3 break-words border-l-2 border-primary pl-3 text-sm">{mine.body}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {others > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={smallButton}>{open ? "HIDE ANSWERS" : `SEE ${others} ${others === 1 ? "ANSWER" : "ANSWERS"}`}</button>}
            {!others && <span className="text-xs text-muted-foreground">Nobody else yet. Check back later.</span>}
            <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(mine.id)} className="text-xs text-muted-foreground underline">Delete mine</button>
          </div>
          {open && !!answers?.length && (
            <ul className="mt-4 grid max-h-96 gap-4 overflow-y-auto border-t border-border pt-4">
              {answers.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <ProfileAvatar src={a.author.avatar_url} name={a.author.display_name || a.author.username} className="size-8" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link to="/u/$username" params={{ username: a.author.username }} className="truncate text-xs font-bold">@{a.author.username}</Link>
                      <button type="button" onClick={() => setReporting(reporting === a.id ? null : a.id)} className="shrink-0 text-[11px] text-muted-foreground underline">Report</button>
                    </div>
                    <p className="mt-0.5 break-words text-sm">{a.body}</p>
                    {reporting === a.id && (
                      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) report.mutate({ profileId: a.author.id, reason: `${reason.trim()} (about their answer: "${a.body}")` }); }}>
                        <input aria-label="What's wrong with it?" autoFocus maxLength={200} placeholder="What's wrong with it?" value={reason} onChange={(e) => setReason(e.target.value)} className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-base" />
                        <button type="submit" disabled={report.isPending || !reason.trim()} className={smallButton}>SEND</button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
