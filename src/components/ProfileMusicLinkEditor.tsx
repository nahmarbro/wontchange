import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { profileExtrasQuery } from "@/lib/posts";
import { saveProfileMusicLink } from "@/lib/profile-music-link.functions";
import { parseMusicLink } from "@/lib/music-links";
import { MusicLinkPicker } from "@/components/MusicLinkPicker";

/** Pick a SoundCloud or Spotify song to show on your profile. It saves on its own with the button below. */
export function ProfileMusicLinkEditor({ username }: { username: string }) {
  const qc = useQueryClient();
  const extras = useQuery(profileExtrasQuery(username));
  const saved = extras.data?.music_link?.url ?? "";
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setValue(saved); }, [saved]);
  const save = async (url: string | null) => {
    setBusy(true);
    try {
      await saveProfileMusicLink({ data: { url } });
      toast.success(url ? "Profile song link saved." : "Profile song link removed.");
      if (!url) setValue("");
      await qc.invalidateQueries({ queryKey: profileExtrasQuery(username).queryKey });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the link.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2">
      <h2 className="pt-4 font-display text-lg font-bold tracking-wider">PROFILE SONG LINK</h2>
      <p className="text-xs text-muted-foreground">Show a SoundCloud or Spotify song on your profile.</p>
      <MusicLinkPicker value={value} onChange={setValue} disabled={busy} />
      <div className="flex gap-3 text-xs">
        <button type="button" disabled={busy || !value.trim() || !parseMusicLink(value) || value.trim() === saved} onClick={() => void save(value.trim())} className="rounded-full border border-border px-3 py-1.5 font-bold disabled:opacity-40">SAVE LINK</button>
        {saved && <button type="button" disabled={busy} onClick={() => void save(null)} className="underline">REMOVE LINK</button>}
      </div>
    </div>
  );
}
