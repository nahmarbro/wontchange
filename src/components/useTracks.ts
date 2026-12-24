import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Track = { id: string; title: string; artist: string; storage_path: string };
/** Songs from the shared music library, for the radio, the decks and the games. */
export const useTracks = (text: string, on: boolean) => useQuery({
  queryKey: ["radio-tracks", text.trim().toLowerCase()], enabled: on, staleTime: 60_000, retry: false,
  queryFn: async () => {
    const words = text.trim().replace(/[%_]/g, "");
    let q = supabase.from("wc3_tracks").select("id,title,artist,storage_path").order("created_at", { ascending: false }).limit(20);
    if (words) q = q.ilike("title", `%${words}%`);
    const r = await q;
    if (r.error) throw new Error("Couldn't load the music.");
    return (r.data ?? []) as Track[];
  },
});
