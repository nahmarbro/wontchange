import { BlurCover } from "@/components/BlurCover";
import { PostCard } from "@/components/PostCard";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { FeedPost } from "@/lib/posts.server";

/** One whole post in a window, with its likes, comments and rating. */
export function PostPeek({ post, onClose }: { post: FeedPost | null; onClose: () => void }) {
  return (
    <Dialog open={!!post} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[94dvh] w-[95vw] max-w-lg grid-cols-1 overflow-y-auto rounded-2xl p-3 pt-12">
        <DialogTitle className="sr-only">Post</DialogTitle>
        <DialogDescription className="sr-only">The whole fit</DialogDescription>
        {post && <PostCard key={post.id} post={post} eager masonry />}
      </DialogContent>
    </Dialog>
  );
}

/** A post's photo filling its box, or its words when there's no photo. */
export function PostFill({ post, eager = false }: { post: FeedPost; eager?: boolean }) {
  if (!post.media_url) return <span className="line-clamp-6 block break-words p-3 text-left text-sm font-bold">{post.caption}</span>;
  if (post.media_type === "video") return <BlurCover post={post} small><video src={`${post.media_url}#t=0.001`} muted playsInline preload="metadata" className="size-full object-cover" /></BlurCover>;
  return <BlurCover post={post} small><img src={post.media_url} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className="size-full object-cover" /></BlurCover>;
}
