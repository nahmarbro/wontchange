import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type LibraryTrack = { id: string; title: string; artist: string };

/** Pick one song from the shared music library (or none). Songs load only when the list is opened. */
export function LibrarySongPicker({ value, onChange, disabled }: { value: LibraryTrack | null; onChange: (track: LibraryTrack | null) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const tracks = useQuery({
    queryKey: ["library-tracks", query.trim().toLowerCase()],
    enabled: open,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      let q = supabase.from("wc3_tracks").select("id,title,artist").order("created_at", { ascending: false }).limit(30);
      if (query.trim()) q = q.ilike("title", `%${query.trim().replace(/[%_]/g, "")}%`);
      const r = await q;
      if (r.error) throw new Error("Could not load the music library.");
      return (r.data ?? []) as LibraryTrack[];
    },
  });
  const label = (t: LibraryTrack) => [t.title, t.artist].filter(Boolean).join(" — ");
  return (
    <div className="grid gap-2 text-xs">
      {value ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>♪ {label(value)}</span>
          <button type="button" disabled={disabled} className="underline" onClick={() => onChange(null)}>Remove song</button>
        </div>
      ) : (
        <button type="button" aria-expanded={open} disabled={disabled} className="justify-self-start rounded-full border border-border px-3 py-1.5 font-medium" onClick={() => setOpen(!open)}>
          {open ? "Close music library" : "Pick a song from the music library"}
        </button>
      )}
      {open && !value && (
        <div className="grid gap-1 rounded-lg border border-border p-2">
          <input aria-label="Search the music library" placeholder="Search songs" value={query} onChange={(e) => setQuery(e.target.value)} className="rounded border border-border bg-background px-2 py-1" />
          <ul className="grid max-h-48 gap-1 overflow-y-auto">
            {tracks.data?.map((t) => (
              <li key={t.id}>
                <button type="button" className="w-full rounded border border-border px-2 py-1 text-left" onClick={() => { onChange(t); setOpen(false); setQuery(""); }}>
                  {label(t)}
                </button>
              </li>
            ))}
          </ul>
          {tracks.isPending && <p className="text-muted-foreground">Loading…</p>}
          {tracks.data && tracks.data.length === 0 && <p className="text-muted-foreground">No songs found.</p>}
          {tracks.error && <p role="alert">{tracks.error.message}</p>}
        </div>
      )}
    </div>
  );
}
