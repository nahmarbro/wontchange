import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { liveRpc } from "@/components/useLiveRoom";

const KEY = ["my-glow"];
const COLORS = [["White", null], ["Pink", "#ff4f9a"], ["Red", "#ff3b3b"], ["Orange", "#ff8a1f"], ["Yellow", "#ffe600"], ["Lime", "#a6ff1a"], ["Green", "#1ed760"], ["Cyan", "#22d3ff"], ["Blue", "#3d7bff"], ["Purple", "#a25bff"]] as const;

/** What you picked, if it's been loaded or changed since you opened the app. Undefined means nobody has asked yet. */
export const useGlowPick = () => useQuery<string | null>({ queryKey: KEY, enabled: false, queryFn: () => null }).data;

/** The color around you when you talk in a live. Everyone sees it. */
export function GlowSettings() {
  const qc = useQueryClient();
  const saved = useQuery<string | null>({ queryKey: KEY, queryFn: async () => ((await liveRpc("wc71_my_glow")) as string | null) ?? null, staleTime: 300_000, retry: false });
  const [custom, setCustom] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), kept = useRef<string | null>(null);
  useEffect(() => { if (saved.data !== undefined && !timer.current) kept.current = saved.data; }, [saved.data]);
  const color = saved.data ?? null;
  // Shows right away, and saves once you stop moving the color picker.
  const pick = (next: string | null) => {
    void qc.cancelQueries({ queryKey: KEY });
    qc.setQueryData(KEY, next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      liveRpc("wc71_set_glow", { p_color: next }).then(() => { kept.current = next; }, (e: unknown) => { qc.setQueryData(KEY, kept.current); toast.error(e instanceof Error ? e.message : "Couldn't save your color. Try again."); });
    }, 400);
  };
  const listed = COLORS.some(([, c]) => c === color), other = listed ? custom ?? "#ff00d4" : color!;
  const swatch = "grid size-11 place-items-center rounded-full border-2";
  return (
    <section className="grid grid-cols-1 gap-4 border-t border-foreground/10 py-5">
      <h3 className="text-sm font-bold">Your glow when you talk</h3>
      <div className="grid h-32 place-items-center overflow-hidden rounded-xl bg-black"><div aria-hidden className="wc-live-talk wc-glow-demo relative isolate size-14 rounded-full" style={{ "--glow": color ?? "#fff" } as CSSProperties}><span className="relative z-10 block size-full rounded-full border-2 border-white/80 bg-neutral-700" /></div></div>
      <div role="group" aria-label="Glow color" className="flex flex-wrap gap-2">
        {COLORS.map(([name, c]) => <button key={name} type="button" aria-label={name} aria-pressed={color === c} disabled={saved.isPending} onClick={() => pick(c)} className={`${swatch} ${color === c ? "border-foreground" : "border-transparent"}`}><span aria-hidden className="size-8 rounded-full" style={{ background: c ?? "#fff" }} /></button>)}
        <label className={`${swatch} relative cursor-pointer ${listed ? "border-transparent" : "border-foreground"} focus-within:outline-2`}><span aria-hidden className="grid size-8 place-items-center rounded-full text-lg font-bold leading-none text-black" style={{ background: listed ? "conic-gradient(#ff3b3b,#ffe600,#1ed760,#22d3ff,#a25bff,#ff3b3b)" : other }}>{listed ? "+" : ""}</span><input type="color" aria-label="Any color" value={other} disabled={saved.isPending} onChange={(e) => { setCustom(e.target.value); pick(e.target.value); }} className="absolute inset-0 size-full cursor-pointer opacity-0" /></label>
      </div>
      <p className="text-xs text-foreground/75">Everyone in the live sees it. Bright colors show up best.</p>
    </section>
  );
}
