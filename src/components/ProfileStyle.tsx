import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { saveProfileStyle } from "@/lib/profile-style.functions";

export type ProfileStyleRow = { mood: string | null; playing: string | null; accent: string | null; layout: "grid" | "list" };
export const ACCENT_PRESETS = ["#e11d48", "#f97316", "#eab308", "#16a34a", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899"] as const;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** A profile's public style (mood, now playing, accent colour, layout). A missing row just means the defaults. */
export const useProfileStyle = (userId: string) =>
  useQuery({
    queryKey: ["profile-style", userId],
    retry: false,
    staleTime: 60_000,
    queryFn: async (): Promise<ProfileStyleRow | null> => {
      const r = await supabase.from("wc65_profile_style").select("mood,playing,accent,layout").eq("user_id", userId).maybeSingle();
      if (r.error) throw new Error("Could not load profile style.");
      const row = r.data as ProfileStyleRow | null;
      return row ? { ...row, accent: row.accent && HEX.test(row.accent) ? row.accent : null } : null;
    },
  });

/** Mood and now-playing chips under the name. Renders nothing when neither is set. */
export function ProfileStatus({ userId }: { userId: string }) {
  const style = useProfileStyle(userId).data;
  if (!style || (!style.mood && !style.playing)) return null;
  const accent = style.accent ?? undefined;
  return (
    <p aria-label="Status" className="mt-2 flex flex-wrap gap-2 text-xs">
      {style.mood && <span className="rounded-full border px-3 py-1" style={{ borderColor: accent }}>{style.mood}</span>}
      {style.playing && <span className="rounded-full border px-3 py-1" style={{ borderColor: accent }}><span aria-hidden="true">♪ </span>{style.playing}</span>}
    </p>
  );
}

/** Editor shown on your own profile only. */
export function ProfileStyleEditor({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const current = useProfileStyle(userId).data;
  const [open, setOpen] = useState(false);
  const [mood, setMood] = useState("");
  const [playing, setPlaying] = useState("");
  const [accent, setAccent] = useState<string | null>(null);
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const save = useMutation({
    mutationFn: () => saveProfileStyle({ data: { mood: mood.trim() || null, playing: playing.trim() || null, accent, layout } }),
    onSuccess: () => { setOpen(false); void qc.invalidateQueries({ queryKey: ["profile-style", userId] }); },
  });
  const start = () => {
    setMood(current?.mood ?? "");
    setPlaying(current?.playing ?? "");
    setAccent(current?.accent ?? null);
    setLayout(current?.layout ?? "grid");
    setOpen(true);
  };
  return (
    <div className="mt-2 text-xs">
      {!open && <button type="button" className="rounded-full border border-border px-3 py-1 font-medium" onClick={start}>Edit status &amp; theme</button>}
      {open && (
        <form className="grid max-w-sm gap-2 rounded-lg border border-border p-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <input aria-label="Mood" maxLength={40} placeholder="Mood (e.g. in my bag)" value={mood} onChange={(e) => setMood(e.target.value)} className="rounded border border-border bg-background px-2 py-1" />
          <input aria-label="Now playing" maxLength={80} placeholder="Now playing (song – artist)" value={playing} onChange={(e) => setPlaying(e.target.value)} className="rounded border border-border bg-background px-2 py-1" />
          <div role="group" aria-label="Accent colour" className="flex flex-wrap items-center gap-1.5">
            {ACCENT_PRESETS.map((c) => (
              <button key={c} type="button" aria-label={`Accent ${c}`} aria-pressed={accent === c} onClick={() => setAccent(c)} className={`size-6 rounded-full border-2 ${accent === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />
            ))}
            <label className="ml-1 flex items-center gap-1">Custom <input type="color" aria-label="Custom accent colour" value={accent ?? "#6366f1"} onChange={(e) => setAccent(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent" /></label>
            {accent && <button type="button" className="underline" onClick={() => setAccent(null)}>Reset</button>}
          </div>
          <div role="group" aria-label="Posts layout" className="flex gap-1">
            {(["grid", "list"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={layout === l} onClick={() => setLayout(l)} className={`rounded-full border border-border px-3 py-1 font-medium ${layout === l ? "bg-primary text-primary-foreground" : ""}`}>{l === "grid" ? "Grid" : "List"}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={save.isPending} className="rounded-full border border-border px-3 py-1 font-medium disabled:opacity-50">{save.isPending ? "Checking…" : "Save"}</button>
            <button type="button" disabled={save.isPending} className="rounded-full border border-border px-3 py-1" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {save.error && <p role="alert">{save.error.message}</p>}
        </form>
      )}
    </div>
  );
}
