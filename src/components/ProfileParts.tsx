import { BlurCover } from "@/components/BlurCover";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Grid3x3, MoreHorizontal, Pencil, Play, RectangleVertical, Share } from "lucide-react";
import { toast } from "sonner";
import { PostCard } from "@/components/PostCard";
import { ProfileAvatar } from "@/components/ProfileBits";
import { StoryDialog } from "@/components/StoriesBar";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { FeedPost } from "@/lib/posts.server";

export type ProfileTab = "posts" | "pins" | "boards" | "guestbook";
/** Whole photos like the feed, or small tiles to skim. */
export type PostsView = "full" | "tiles";

/** The big picture on a profile. With a ring it plays their stories; without one it opens up close. */
export function ProfilePicture({ src, name, stories, currentUserId }: { src: string | null; name: string; stories: FeedPost[]; currentUserId?: string }) {
  const [story, setStory] = useState<number | null>(null);
  const [big, setBig] = useState(false);
  const face = <ProfileAvatar src={src} name={name} className="size-32 text-4xl sm:size-40" />;
  if (!stories.length && !src) return face;
  return (
    <>
      <button type="button" aria-label={stories.length ? `Watch ${name}'s story` : `See ${name}'s picture up close`} onClick={() => (stories.length ? setStory(0) : setBig(true))} className={`shrink-0 rounded-full transition-transform active:scale-95 ${stories.length ? "p-1 ring-[3px] ring-verified" : ""}`}>{face}</button>
      {story !== null && <StoryDialog stories={stories} index={story} onIndex={setStory} onClose={() => setStory(null)} currentUserId={currentUserId} />}
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent className="w-[92vw] max-w-lg border-0 bg-transparent p-0 text-white shadow-none">
          <DialogTitle className="sr-only">{name}'s picture</DialogTitle>
          <DialogDescription className="sr-only">Up close</DialogDescription>
          {src && <img src={src} alt={`${name}'s profile picture`} className="max-h-[80dvh] w-full rounded-2xl object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  );
}

const round = "inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-border bg-background/60 px-4 text-[13px] font-bold transition-transform active:scale-95";

/** Follow, message and share in one row. Everything else waits behind the last button. */
export function ProfileActions({ username, name, main, more, moreLabel }: { username: string; name: string; main: ReactNode; more: ReactNode; moreLabel: "Edit" | "More" }) {
  const [open, setOpen] = useState(false);
  async function share() {
    const url = `${window.location.origin}/u/${username}`;
    if (typeof navigator.share === "function") {
      // Closing the share sheet isn't a problem to tell anyone about.
      await navigator.share({ title: `${name} on WONTCHANGE`, url }).catch(() => undefined);
      return;
    }
    try { await navigator.clipboard.writeText(url); toast.success("Link copied."); }
    catch { toast.error("Couldn't copy the link."); }
  }
  const Icon = moreLabel === "Edit" ? Pencil : MoreHorizontal;
  return (
    <div className="mt-5">
      <div className="wc-profile-acts flex flex-wrap items-start gap-2">
        {main}
        {more && moreLabel === "Edit" && <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={round}><Icon aria-hidden className="size-4" />{open ? "Done" : "Edit profile"}</button>}
        <button type="button" aria-label="Share profile" onClick={() => void share()} className={round}><Share aria-hidden className="size-4" />{!main && "Share"}</button>
        {more && moreLabel === "More" && <button type="button" aria-label="More" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={round}><Icon aria-hidden className="size-4" /></button>}
      </div>
      {open && more && <div className="wc-feed-drawer mt-3 max-w-md rounded-2xl border border-border bg-background/80 p-4 backdrop-blur-md">{more}</div>}
    </div>
  );
}

/** Stays at the top while you scroll. The pill slides to the tab you pick. */
export function ProfileTabs({ tab, onTab, posts, guestbook, view, onView }: { tab: ProfileTab; onTab: (tab: ProfileTab) => void; posts: number; guestbook: boolean; view: PostsView; onView: (view: PostsView) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const place = () => {
      const on = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (on) setPill({ left: on.offsetLeft, width: on.offsetWidth });
    };
    place();
    if (!bar.current || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(place);
    watch.observe(bar.current);
    return () => watch.disconnect();
  }, [tab, posts, guestbook]);
  const tabs: [ProfileTab, string][] = [["posts", posts ? `Posts ${posts}` : "Posts"], ["pins", "Pinned"], ["boards", "Boards"], ...(guestbook ? [["guestbook", "Guestbook"] as [ProfileTab, string]] : [])];
  return (
    <div className="sticky top-2 z-10 mt-8 flex items-center justify-between gap-2">
      <div ref={bar} role="tablist" aria-label="Profile" className="wc-feed-row relative flex min-w-0 overflow-x-auto rounded-full border border-border bg-background/80 p-1 backdrop-blur-md">
        {pill && <span aria-hidden className="absolute inset-y-1 rounded-full bg-foreground transition-[left,width] duration-300 motion-reduce:transition-none" style={pill} />}
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)} className={`relative min-h-10 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold transition-colors ${tab === id ? "text-background" : "text-foreground"}`}>{label}</button>
        ))}
      </div>
      {tab === "posts" && posts > 0 && (
        <button type="button" aria-label={view === "full" ? "Show small tiles" : "Show full photos"} onClick={() => onView(view === "full" ? "tiles" : "full")} className="grid size-12 shrink-0 place-items-center rounded-full border border-border bg-background/80 backdrop-blur-md transition-transform active:scale-90">
          {view === "full" ? <Grid3x3 aria-hidden className="size-[18px]" /> : <RectangleVertical aria-hidden className="size-[18px]" />}
        </button>
      )}
    </div>
  );
}

function Tile({ post, onOpen }: { post: FeedPost; onOpen: () => void }) {
  return (
    <button type="button" aria-label={post.caption ? `Open post: ${post.caption.slice(0, 80)}` : "Open post"} onClick={onOpen} className="wc-profile-tile relative aspect-[4/5] overflow-hidden rounded-xl bg-card text-left">
      {!post.media_url ? <span className="line-clamp-5 break-words p-3 text-xs font-medium">{post.caption}</span>
        : <BlurCover post={post} small>{post.media_type === "video" ? <><video src={`${post.media_url}#t=0.001`} muted playsInline preload="metadata" className="size-full object-cover" /><Play aria-hidden className="absolute right-2 top-2 size-4 fill-white text-white drop-shadow" /></>
        : <img src={post.media_url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}</BlurCover>}
    </button>
  );
}

export function ProfilePosts({ posts, view, list, backdrop, theme }: { posts: FeedPost[]; view: PostsView; /** The owner picked one column. */ list: boolean; backdrop: boolean; theme: CSSProperties }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const at = posts.findIndex((post) => post.id === openId), post = posts[at];
  const arrow = "grid size-11 place-items-center rounded-full border border-border transition-transform active:scale-90 disabled:opacity-30";
  if (view === "full") return (
    <div key="full" className={`wc-profile-swap mt-5 ${list ? "mx-auto max-w-xl" : "columns-1 gap-4 sm:columns-2 lg:columns-3"}`}>
      {posts.map((item, i) => <PostCard key={item.id} post={item} eager={i < 3} showProfileBackdrop={backdrop} masonry onProfile />)}
    </div>
  );
  return (
    <>
      <div key="tiles" className="wc-profile-swap mt-5 grid grid-cols-3 gap-1.5 sm:gap-3">
        {posts.map((item) => <Tile key={item.id} post={item} onOpen={() => setOpenId(item.id)} />)}
      </div>
      <Dialog open={!!post} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
        {/* The window opens outside the page, so it has to be given the profile's colors. */}
        <DialogContent style={theme} className="max-h-[94dvh] w-[95vw] max-w-lg grid-cols-1 gap-3 overflow-y-auto rounded-2xl p-3 text-foreground">
          <DialogTitle className="sr-only">Post</DialogTitle>
          <DialogDescription className="sr-only">Use the arrows to see the next one</DialogDescription>
          <div className="flex items-center gap-2 pr-10">
            <button type="button" aria-label="Previous post" disabled={at <= 0} onClick={() => setOpenId(posts[at - 1]!.id)} className={arrow}><ChevronLeft aria-hidden className="size-5" /></button>
            <button type="button" aria-label="Next post" disabled={at >= posts.length - 1} onClick={() => setOpenId(posts[at + 1]!.id)} className={arrow}><ChevronRight aria-hidden className="size-5" /></button>
            {post && <span className="text-xs text-muted-foreground">{at + 1} of {posts.length}</span>}
          </div>
          {post && <PostCard key={post.id} post={post} eager masonry onProfile />}
        </DialogContent>
      </Dialog>
    </>
  );
}
