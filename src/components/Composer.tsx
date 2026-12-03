import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Music, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createPost } from "@/lib/posts.functions";
import { extractHashtags } from "@/lib/hashtags";

const field = "w-full border border-border bg-background px-3 py-2 text-sm focus:outline-hidden";

async function upload(userId: string, file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
  if (error) throw new Error("Upload failed. Files must be under 50 MB (20 MB for video and music).");
  return path;
}

export function Composer({ userId, onDone }: { userId: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const create = useServerFn(createPost);
  const [kind, setKind] = useState<"post" | "story">("post");
  const [caption, setCaption] = useState("");
  const [media, setMedia] = useState<File | null>(null);
  const [music, setMusic] = useState<File | null>(null);
  const [musicTitle, setMusicTitle] = useState("");
  const preview = media ? URL.createObjectURL(media) : null;

  const submit = useMutation({
    mutationFn: async () => {
      const mediaPath = media ? await upload(userId, media) : null;
      const musicPath = music ? await upload(userId, music) : null;
      return create({
        data: {
          kind,
          caption,
          mediaPath,
          mediaType: media ? (media.type.startsWith("video") ? "video" : "image") : null,
          musicPath,
          musicTitle: music ? musicTitle || music.name.replace(/\.[^.]+$/, "") : "",
        },
      });
    },
    onSuccess: (r) => {
      if (!r.ok) { toast.error(r.message, { duration: 8000 }); return; }
      toast.success(r.message);
      setCaption(""); setMedia(null); setMusic(null); setMusicTitle("");
      qc.invalidateQueries();
      onDone?.();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't post."),
  });

  const tags = extractHashtags(caption);
  return (
    <div className="max-w-md space-y-3 border border-border bg-card p-5">
      <div role="tablist" className="grid grid-cols-2 border border-border text-[11px] font-bold tracking-wider">
        {(["post", "story"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={kind === k ? "bg-primary py-2 text-primary-foreground" : "py-2"}>
            {k === "post" ? "POST" : "STORY · 24H"}
          </button>
        ))}
      </div>

      {preview && media ? (
        <div className="relative">
          {media.type.startsWith("video") ? <video src={preview} controls className="max-h-80 w-full object-contain" /> : <img src={preview} alt="Preview" className="max-h-80 w-full object-contain" />}
          <button aria-label="Remove photo or video" onClick={() => setMedia(null)} className="absolute right-2 top-2 bg-background/80 p-1"><X className="size-4" /></button>
        </div>
      ) : (
        <label className="flex cursor-pointer items-center justify-center gap-2 border border-dashed border-border py-8 text-xs tracking-wider text-muted-foreground">
          <ImagePlus className="size-4" /> ADD PHOTO OR VIDEO
          <input type="file" accept="image/*,video/*" aria-label="Photo or video" className="sr-only" onChange={(e) => setMedia(e.target.files?.[0] ?? null)} />
        </label>
      )}

      <textarea value={caption} maxLength={2200} rows={3} onChange={(e) => setCaption(e.target.value)} placeholder="Say something kind… add #hashtags to reach more people" aria-label="Caption" className={field} />
      {tags.length > 0 && <p className="text-[11px] text-verified">{tags.map((t) => `#${t}`).join("  ")}</p>}

      {music ? (
        <div className="space-y-2 border border-border p-2">
          <div className="flex items-center gap-2 text-xs"><Music className="size-4" /><span className="min-w-0 flex-1 truncate">{music.name}</span><button aria-label="Remove music" onClick={() => setMusic(null)}><X className="size-4" /></button></div>
          <input value={musicTitle} maxLength={100} onChange={(e) => setMusicTitle(e.target.value)} placeholder="Song name" aria-label="Song name" className={field} />
        </div>
      ) : (
        <label className="flex cursor-pointer items-center gap-2 text-xs tracking-wider text-muted-foreground">
          <Music className="size-4" /> ADD MUSIC
          <input type="file" accept="audio/*" aria-label="Music" className="sr-only" onChange={(e) => setMusic(e.target.files?.[0] ?? null)} />
        </label>
      )}

      <button onClick={() => submit.mutate()} disabled={submit.isPending || (!media && !caption.trim())} className="w-full bg-primary px-4 py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">
        {submit.isPending ? "SAFETY CHECK…" : kind === "story" ? "SHARE STORY" : "POST"}
      </button>
      <p className="text-[10px] leading-relaxed text-muted-foreground">Every post is safety-checked. Be kind — hate, bullying and adult content are never allowed.</p>
    </div>
  );
}
