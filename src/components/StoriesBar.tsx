import { useState } from "react";
import { X } from "lucide-react";
import type { FeedPost } from "@/lib/posts.server";
import { ProfileAvatar } from "@/components/ProfileBits";
import { Caption, MusicBar, PostMedia } from "@/components/PostCard";
import { MusicLinkChip } from "@/components/MusicLinkPicker";

export function StoriesBar({ stories }: { stories: FeedPost[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!stories.length) return null;
  const s = open !== null ? stories[open] : undefined;
  return (
    <section aria-label="Stories" className="mt-8">
      <div className="flex gap-4 overflow-x-auto pb-2">
        {stories.map((st, i) => (
          <button key={st.id} onClick={() => setOpen(i)} className="flex w-16 shrink-0 flex-col items-center gap-1">
            <span className={`rounded-full p-0.5 ring-2 ${st.status === "friends" ? "ring-green-500" : "ring-verified"}`}>
              <ProfileAvatar src={st.author.avatar_url} name={st.author.display_name || st.author.username} className="size-14" />
            </span>
            <span className="w-full truncate text-[10px]">@{st.author.username}</span>
          </button>
        ))}
      </div>
      {s && (
        <div role="dialog" aria-label={`Story by @${s.author.username}`} className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-sm border border-border bg-card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-3 text-xs font-bold">
              <span>@{s.author.username}{s.status === "friends" && <span className="ml-2 text-[10px] tracking-wider text-green-500">CLOSE FRIENDS</span>}</span>
              <button aria-label="Close story" onClick={() => setOpen(null)}><X className="size-5" /></button>
            </div>
            <PostMedia post={s} eager />
            <div className="p-3">
              {s.caption && <Caption text={s.caption} />}
              <MusicBar url={s.music_url} title={s.music_title} />
              {s.library_music && <MusicBar url={s.library_music.url} title={s.library_music.title || "Library music"} />}
              {s.music_link && <MusicLinkChip link={s.music_link} />}
              <div className="mt-3 flex justify-between text-[11px] tracking-wider">
                <button disabled={open === 0} onClick={() => setOpen((o) => (o ?? 1) - 1)} className="disabled:opacity-30">‹ PREV</button>
                <button disabled={open === stories.length - 1} onClick={() => setOpen((o) => (o ?? 0) + 1)} className="disabled:opacity-30">NEXT ›</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
