import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Music, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CAROUSEL_PHOTO_LIMIT, createPost } from "@/lib/posts.functions";
import { extractHashtags } from "@/lib/hashtags";
import { musicUploadMime } from "@/lib/upload-media";
import { LibrarySongPicker, type LibraryTrack } from "@/components/LibrarySongPicker";
import { MusicLinkPicker } from "@/components/MusicLinkPicker";
import { parseMusicLink } from "@/lib/music-links";

const field = "w-full border border-border bg-background px-3 py-2 text-sm focus:outline-hidden";
const MAX_PHOTOS = 10;

const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const MAX_MUSIC_BYTES = 20 * 1024 * 1024;

async function upload(userId: string, file: File, isAudio = false) {
  const limit = isAudio ? MAX_MUSIC_BYTES : MAX_MEDIA_BYTES;
  if (file.size <= 0 || file.size > limit) {
    throw new Error(isAudio ? "Music must be 20 MB or smaller." : "Photos and videos must be 50 MB or smaller.");
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const contentType = isAudio ? musicUploadMime(file) ?? file.type : file.type;
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType });
  if (error) throw new Error("Upload failed. Check the 50 MB media limit in Supabase Storage settings.");
  return path;
}

// Multi-photo posts are safety-checked one photo at a time. Full-size phone photos are too
// big for the free image reviewer, so each still photo is shrunk to a sharp 1600px JPEG first.
// GIFs are left alone so they keep their animation.
const CAROUSEL_MAX_SIDE = 1600;
async function shrinkCarouselPhoto(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, CAROUSEL_MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Composer({ userId, onDone }: { userId: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const create = useServerFn(createPost);
  const [kind, setKind] = useState<"post" | "story">("post");
  const [caption, setCaption] = useState("");
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [music, setMusic] = useState<File | null>(null);
  const [musicTitle, setMusicTitle] = useState("");
  const [track, setTrack] = useState<LibraryTrack | null>(null);
  const [musicLink, setMusicLink] = useState("");
  const [audience, setAudience] = useState<"public" | "friends">("public");

  const previews = useMemo(
    () => mediaFiles.map((f) => ({ file: f, url: URL.createObjectURL(f) })),
    [mediaFiles],
  );
  useEffect(() => {
    return () => {
      for (const p of previews) URL.revokeObjectURL(p.url);
    };
  }, [previews]);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const list = Array.from(incoming);
    const accepted = list.filter((file) => {
      const validType = file.type.startsWith("image/") || file.type.startsWith("video/");
      if (!validType) return false;
      if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
        toast.error(`${file.name} is too large. Photos and videos must be 50 MB or smaller.`);
        return false;
      }
      return true;
    });
    if (!accepted.length) return;
    const firstVideo = accepted.find((f) => f.type.startsWith("video/"));
    if (firstVideo) {
      setMediaFiles([firstVideo]);
      return;
    }
    const images = accepted.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setMediaFiles((prev) => {
      const existingImages = prev.filter((f) => f.type.startsWith("image"));
      const combined = [...existingImages, ...images].slice(0, MAX_PHOTOS);
      if (existingImages.length + images.length > MAX_PHOTOS) {
        toast.info(`You can add up to ${MAX_PHOTOS} photos per post.`);
      }
      return combined;
    });
  };

  const submit = useMutation({
    mutationFn: async () => {
      if (musicLink.trim() && !music && !track && !parseMusicLink(musicLink)) throw new Error("That isn't a SoundCloud or Spotify song link.");
      const files = mediaFiles.length > 1 ? await Promise.all(mediaFiles.map(shrinkCarouselPhoto)) : mediaFiles;
      if (files.length > 1 && files.some((file) => file.size > CAROUSEL_PHOTO_LIMIT)) {
        throw new Error("Each carousel photo must be 8 MB or smaller.");
      }
      const first = files[0] ?? null;
      const mediaPath = first ? await upload(userId, first) : null;
      const musicPath = music ? await upload(userId, music, true) : null;
      const extraMediaPaths = [];
      for (const photo of files.slice(1)) extraMediaPaths.push(await upload(userId, photo));
      const res = await create({
        data: {
          kind,
          caption,
          mediaPath,
          mediaType: first ? (first.type.startsWith("video") ? "video" : "image") : null,
          musicPath,
          extraMediaPaths,
          musicTitle: music ? musicTitle || music.name.replace(/\.[^.]+$/, "") : "",
          ...(track && !music ? { trackId: track.id } : {}),
          ...(musicLink.trim() && !music && !track ? { musicLink: musicLink.trim() } : {}),
          ...(kind === "story" && audience === "friends" ? { audience: "friends" as const } : {}),
        },
      });
      return res;
    },
    onSuccess: (r) => {
      if (!r.ok) { toast.error(r.message, { duration: 8000 }); return; }
      toast.success(r.message);
      setCaption(""); setMediaFiles([]); setMusic(null); setMusicTitle(""); setTrack(null); setMusicLink(""); setAudience("public");
      qc.invalidateQueries();
      onDone?.();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't post."),
  });

  const tags = extractHashtags(caption);
  const isVideo = mediaFiles[0]?.type.startsWith("video") ?? false;
  return (
    <div className="max-w-md space-y-3 border border-border bg-card p-5">
      <div role="tablist" className="grid grid-cols-2 border border-border text-[11px] font-bold tracking-wider">
        {(["post", "story"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={kind === k ? "bg-primary py-2 text-primary-foreground" : "py-2"}>
            {k === "post" ? "POST" : "STORY · 24H"}
          </button>
        ))}
      </div>

      {previews.length > 0 ? (
        <div className="space-y-2">
          {isVideo ? (
            <div className="relative">
              <video src={previews[0]?.url} controls className="max-h-80 w-full object-contain" />
              <button aria-label="Remove video" onClick={() => setMediaFiles([])} className="absolute right-2 top-2 bg-background/80 p-1"><X className="size-4" /></button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                {previews.map((p, idx) => (
                  <div key={`${p.file.name}-${idx}`} className="relative aspect-square overflow-hidden border border-border">
                    <img src={p.url} alt={`Photo ${idx + 1}`} className="size-full object-cover" />
                    <button
                      type="button"
                      aria-label={`Remove photo ${idx + 1}`}
                      onClick={() => setMediaFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute right-1 top-1 bg-background/85 p-0.5"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>{previews.length} / {MAX_PHOTOS} photos</span>
                {previews.length < MAX_PHOTOS && (
                  <label className="cursor-pointer font-bold tracking-wider text-foreground hover:underline">
                    + ADD MORE PHOTOS
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      aria-label="Add more photos"
                      className="sr-only"
                      onChange={(e) => {
                        addFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <label className="flex cursor-pointer items-center justify-center gap-2 border border-dashed border-border py-8 text-xs tracking-wider text-muted-foreground">
          <ImagePlus className="size-4" /> ADD PHOTOS OR VIDEO
          <input
            type="file"
            accept="image/*,video/*"
            multiple
            aria-label="Photos or video"
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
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
          <input type="file" accept="audio/*,.m4a,.mp3,.wav,.aac" aria-label="Music" className="sr-only" onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            if (file && (file.size <= 0 || file.size > MAX_MUSIC_BYTES)) {
              toast.error("Music must be 20 MB or smaller.");
              e.target.value = "";
              return;
            }
            setMusic(file);
          }} />
        </label>
      )}

      {kind === "story" && (
        <fieldset className="flex flex-wrap items-center gap-3 text-xs">
          <legend className="sr-only">Who can see this story</legend>
          <label className="flex items-center gap-1.5"><input type="radio" name="story-audience" checked={audience === "public"} onChange={() => setAudience("public")} /> Everyone</label>
          <label className="flex items-center gap-1.5"><input type="radio" name="story-audience" checked={audience === "friends"} onChange={() => setAudience("friends")} /> Close friends only</label>
        </fieldset>
      )}

      {!music && <LibrarySongPicker value={track} onChange={setTrack} disabled={submit.isPending} />}
      {!music && !track && <MusicLinkPicker value={musicLink} onChange={setMusicLink} disabled={submit.isPending} />}

      <button onClick={() => submit.mutate()} disabled={submit.isPending || (mediaFiles.length === 0 && !caption.trim() && !music && !track && !parseMusicLink(musicLink))} className="w-full bg-primary px-4 py-3 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">
        {submit.isPending ? "SAFETY CHECK…" : kind === "story" ? "SHARE STORY" : "POST"}
      </button>
      <p className="text-[10px] leading-relaxed text-muted-foreground">Photos and videos can be up to 50 MB each. Music is limited to 20 MB. Every post is safety-checked. Be kind — hate, bullying and adult content are never allowed.</p>
    </div>
  );
}
