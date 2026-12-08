import { useState } from "react";
import { X } from "lucide-react";
import type { FeedPost } from "@/lib/posts.server";
import { ProfileAvatar } from "@/components/ProfileBits";
import { Caption, MusicBar, PostMedia } from "@/components/PostCard";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { AddToHighlight } from "@/components/Highlights";

/** The story viewer: one story at a time with previous/next. Used by the stories bar and by highlights. */
export function StoryDialog({ stories, index, onIndex, onClose, currentUserId, extra }: {
  stories: FeedPost[]; index: number; onIndex: (next: number) => void; onClose: () => void; currentUserId?: string; extra?: (story: FeedPost) => React.ReactNode;
}) {
  const s = stories[index];
  if (!s) return null;
  return (
    <div role="dialog" aria-label={`Story by @${s.author.username}`} className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4" onClick={onClose}>
      <div className="w-full max-w-sm border border-border bg-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-3 text-xs font-bold">
          <span>@{s.author.username}{s.status === "friends" && <span className="ml-2 text-[10px] tracking-wider text-green-500">CLOSE FRIENDS</span>}</span>
          <button aria-label="Close story" onClick={onClose}><X className="size-5" /></button>
        </div>
        <PostMedia post={s} eager />
        <div className="p-3">
          {s.caption && <Caption text={s.caption} />}
          <MusicBar url={s.music_url} title={s.music_title} />
          {s.library_music && <MusicBar url={s.library_music.url} title={s.library_music.title || "Library music"} />}
          {s.music_link && <MusicLinkChip link={s.music_link} />}
          {currentUserId && currentUserId === s.author.id && s.status === "published" && <AddToHighlight storyId={s.id} username={s.author.username} />}
          {extra?.(s)}
          <div className="mt-3 flex justify-between text-[11px] tracking-wider">
            <button disabled={index === 0} onClick={() => onIndex(index - 1)} className="disabled:opacity-30">‹ PREV</button>
            <button disabled={index === stories.length - 1} onClick={() => onIndex(index + 1)} className="disabled:opacity-30">NEXT ›</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StoriesBar({ stories, currentUserId }: { stories: FeedPost[]; currentUserId?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!stories.length) return null;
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
      {open !== null && <StoryDialog stories={stories} index={open} onIndex={setOpen} onClose={() => setOpen(null)} currentUserId={currentUserId} />}
    </section>
  );
}
