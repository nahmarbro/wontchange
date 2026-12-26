import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff } from "lucide-react";
import { toast } from "sonner";
import { blurRpc, coverFor, HIDDEN, shownQuery, type BlurWhy, type Shown } from "@/lib/blur";
import { inPhoneApp } from "@/lib/native";
import { useUser } from "@/lib/session";

type Covered = { blur?: BlurWhy | null; media_type?: string | null; author?: { id: string } | null };

/** Blurs a post's picture until the person wants to see it. Posts with nothing to blur are drawn exactly as before. */
export function BlurCover({ post, small = false, children }: { post: Covered; /** A tile that opens the post when it's tapped. */ small?: boolean; children: ReactNode }) {
  return post.blur ? <Cover why={post.blur} video={post.media_type === "video"} by={post.author?.id} small={small}>{children}</Cover> : <>{children}</>;
}

function Cover({ why, video, by, small, children }: { why: BlurWhy; video: boolean; by?: string; small: boolean; children: ReactNode }) {
  const { user } = useUser();
  const shown = useQuery(shownQuery(user?.id ?? "")).data ?? HIDDEN;
  const [open, setOpen] = useState(false);
  const cover = coverFor(why, shown, inPhoneApp());
  if (cover === "open" || (open && cover === "tap") || (user && user.id === by)) return <>{children}</>;
  const name = why === "revealing" ? "Revealing" : "Sensitive";
  const help = !user ? "Sign in to see this. 18 and older only." : cover === "tap" ? null : cover === "site" ? "Hidden in the app. You can change that in Settings on the Wontchange website." : "Only for people 18 and older.";
  return (
    <span className={`relative block overflow-hidden bg-neutral-900 ${small ? "size-full" : ""}`}>
      {/* A video would still play its sound, and someone signed out shouldn't be sent the picture at all. */}
      {!video && user ? <span aria-hidden="true" inert className={`pointer-events-none block scale-110 blur-2xl ${small ? "size-full" : ""}`}>{children}</span> : <span aria-hidden="true" className={small ? "block size-full" : "block aspect-[4/5] max-h-[75dvh] w-full"} />}
      <span className="absolute inset-0 z-10 grid place-content-center justify-items-center gap-2 bg-black/45 p-4 text-center text-white">
        <EyeOff aria-hidden className={small ? "size-5" : "size-7"} />
        {small ? <span className="sr-only">Blurred: {name}</span> : <>
          <span className="text-sm font-bold">{name}</span>
          {help ? <span className="max-w-60 text-xs">{help}</span>
            : <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} className="min-h-11 rounded-full bg-white px-5 text-sm font-bold text-black">Show</button>}
        </>}
      </span>
    </span>
  );
}

const ROWS: [BlurWhy, string, string][] = [
  ["revealing", "Show revealing photos", "Very revealing photos and videos won't be blurred."],
  ["drugs", "Show drug-related photos", "Photos that show hard drugs won't be blurred."],
];
/** Settings > Sensitive photos. */
export function BlurSettings({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const query = shownQuery(userId), mine = useQuery(query), shown = mine.data ?? HIDDEN, app = inPhoneApp();
  const save = useMutation({
    mutationFn: async (next: Shown) => { await blurRpc("wc102_show", { p_revealing: next.revealing, p_drugs: next.drugs }); return next; },
    onSuccess: (next) => qc.setQueryData(query.queryKey, next),
    onError: (e) => toast.error(e.message),
  });
  return (
    <section aria-label="Sensitive photos" className="grid gap-1 text-sm">
      <p className="text-muted-foreground">Some photos and videos start out blurred. Turn these on to always see them.</p>
      {ROWS.map(([key, title, hint]) => {
        // Apple wants this one switched from the website.
        const locked = app && key === "revealing";
        return (
          <div key={key} className="flex items-center justify-between gap-4 py-3">
            <div><p className="font-semibold">{title}</p><p className="text-xs text-muted-foreground">{locked ? "You can only change this on the Wontchange website." : hint}</p></div>
            <button type="button" role="switch" aria-checked={shown[key]} aria-label={title} disabled={locked || !shown.adult || save.isPending} onClick={() => save.mutate({ ...shown, [key]: !shown[key] })}
              className={`relative h-7 w-12 shrink-0 rounded-full border border-border transition-colors disabled:opacity-50 ${shown[key] ? "bg-primary" : "bg-muted"}`}>
              <span aria-hidden="true" className={`absolute top-0.5 size-5 rounded-full bg-background shadow transition-all ${shown[key] ? "left-6" : "left-0.5"}`} />
            </button>
          </div>
        );
      })}
      {mine.isError && <p role="alert">Couldn't load this setting. Try again in a moment.</p>}
    </section>
  );
}
