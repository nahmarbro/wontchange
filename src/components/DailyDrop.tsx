import { useState } from "react";
import { ReportForm } from "@/components/ReportForm";
import { useUnblockedFor } from "@/lib/blocks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { shrink, upload } from "@/components/useTogether";
import { dropFor } from "@/lib/daily-drop";
import { getDrop, postDrop, removeDrop } from "@/lib/daily-drop.functions";
import { reportContent } from "@/lib/posts.functions";

const showError = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

/** One theme and one photo each a day. Everybody else's show up once yours is in. */
export function DailyDrop({ userId }: { userId: string }) {
  const qc = useQueryClient(), key = ["daily-drop", userId], refresh = () => void qc.invalidateQueries({ queryKey: key });
  const today = useQuery({ queryKey: key, queryFn: () => getDrop(), staleTime: 60_000, retry: false }).data;
  const post = useMutation({ mutationFn: async (v: { day: string; file: File }) => postDrop({ data: { day: v.day, photo: await upload(userId, await shrink(v.file)) } }), onSuccess: () => { toast.success("Dropped."); refresh(); }, onError: (e) => { showError(e); refresh(); } });
  const remove = useMutation({ mutationFn: (id: string) => removeDrop({ data: { id } }), onSuccess: refresh, onError: showError });
  const report = useMutation({ mutationFn: (v: { profileId: string; reason: string }) => reportContent({ data: v }), onSuccess: () => { setReporting(null); toast.success("Thanks. A moderator will take a look."); }, onError: showError });
  const [reporting, setReporting] = useState<string | null>(null), { keep } = useUnblockedFor(userId);
  // The feed should never depend on this loading.
  if (!today?.day) return null;
  const { day, mine, count } = today, theme = dropFor(day);
  const drops = today.drops && keep(today.drops, (d) => d.user_id), reported = drops?.find((d) => d.id === reporting);
  return (
    <section aria-label="Daily drop" className="mt-6 rounded-3xl bg-[#3ddcff] p-5 text-black">
      <p className="text-sm font-bold">Today's drop</p>
      <h2 className="mt-1 break-words font-display text-2xl font-extrabold leading-tight sm:text-3xl">{theme}</h2>
      {!mine && <div className="mt-4 flex flex-wrap items-center gap-4">
        <label className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-black px-6 text-sm font-bold text-white focus-within:outline-2 ${post.isPending ? "opacity-60" : ""}`}><Camera aria-hidden className="size-5" />{post.isPending ? "Checking your photo…" : "Drop a photo"}<input type="file" accept="image/*" className="sr-only" disabled={post.isPending} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) post.mutate({ day, file }); }} /></label>
        <p className="text-sm font-medium">{count ? `${count} ${count === 1 ? "photo" : "photos"} hidden until yours is in` : "Be the first one in"}</p>
      </div>}
      {drops && <ul className="wc-feed-row -mx-5 mt-4 flex snap-x gap-3 overflow-x-auto px-5">{drops.map((d) => <li key={d.id} className="w-36 shrink-0 snap-start sm:w-44">
        <img src={d.photo} alt={`${theme}, by @${d.username}`} loading="lazy" className="aspect-[3/4] w-full rounded-2xl object-cover" />
        <p className="mt-1.5 flex items-center justify-between gap-2 text-xs"><Link to="/u/$username" params={{ username: d.username }} className="truncate font-bold">@{d.username}</Link>
          {d.can_remove ? <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(d.id)} className="min-h-8 shrink-0 underline">{d.mine ? "Delete" : "Remove"}</button> : <button type="button" aria-expanded={reporting === d.id} onClick={() => setReporting(reporting === d.id ? null : d.id)} className="min-h-8 shrink-0 underline">Report</button>}</p>
      </li>)}</ul>}
      {reported && <ReportForm key={reported.id} busy={report.isPending} onCancel={() => setReporting(null)} onSend={(why) => report.mutate({ profileId: reported.user_id, reason: `${why} (their daily drop photo, ${day}, ${reported.id})` })} />}
      {drops && drops.length < 2 && <p className="mt-3 text-sm font-medium">You're the first one. Check back later.</p>}
    </section>
  );
}
