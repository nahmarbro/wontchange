import { clipEnded, songName } from "@/lib/song-clip";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Flag, Heart, Music, Trash2 } from "lucide-react";
import { MusicLinkChip } from "@/components/MusicLinkPicker";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { FeedPost } from "@/lib/posts.server";
import { deletePost, reportContent } from "@/lib/posts.functions";
import { splitHashtags } from "@/lib/hashtags";
import { postLikes, postPhotos } from "@/lib/post-lookups";
import { useUser } from "@/lib/session";
import { BlurCover } from "@/components/BlurCover";
import { BlurPost } from "@/components/BlurPost";
import { PostVideo } from "@/components/PostVideo";
import { FeedPostSound } from "@/components/FeedPostSound";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";
import { FitCrown } from "@/components/FitCrown";
import { NearViewport } from "@/components/NearViewport";
import { FeedActions } from "@/components/FeedActions";
import { OwnerName } from "@/components/OwnerName";
import { PinToFeed } from "@/components/PinToFeed";
import { ago } from "@/lib/ago";
import { SaveToBoard } from "@/components/SaveToBoard";
import {
  OutfitRating,
  PinButton,
  FollowButton,
} from "@/components/wontchange-v6-social";
import {
  BlockButton,
  ModerationDelete,
  OwnerBanControl,
  MusicSelection,
  PostFeatures,
  type ModerateCallback,
} from "@/components/wontchange-all-in-one";
import { wc3Moderate } from "@/lib/moderation-kit.functions";

export function Caption({ text }: { text: string }) {
  return (
    <p className="mt-2 whitespace-pre-wrap break-words text-sm">
      {splitHashtags(text).map((p, i) =>
        p.tag ? (
          <Link
            key={i}
            to="/tag/$tag"
            params={{ tag: p.tag }}
            className="font-bold text-verified hover:underline"
          >
            {p.text}
          </Link>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

export function PostMedia(props: { post: FeedPost; eager?: boolean; autoPlayInView?: boolean; pauseOutOfView?: boolean; transparentPhoto?: boolean; natural?: boolean }) {
  return props.post.media_url ? <BlurCover post={props.post}><OpenMedia {...props} /></BlurCover> : null;
}
function OpenMedia({
  post, eager, autoPlayInView, pauseOutOfView, transparentPhoto, natural = false,
}: {
  post: FeedPost; eager?: boolean; autoPlayInView?: boolean; pauseOutOfView?: boolean; transparentPhoto?: boolean; natural?: boolean;
}) {
  const [extraUrls, setExtraUrls] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const photo = useRef<HTMLImageElement>(null), from = useRef<{ x: number; y: number } | null>(null);
  // A photo that finished before the page woke up never says so.
  useEffect(() => { if (photo.current?.complete) setReady(true); }, []);

  useEffect(() => {
    if (!post.media_url || post.media_type === "video") return;
    let active = true;
    setExtraUrls([]);
    setIndex(0);
    postPhotos(post.id).then((urls) => { if (active && urls?.length) setExtraUrls(urls); }, () => undefined);
    return () => {
      active = false;
    };
  }, [post.id, post.media_url, post.media_type]);

  // Phones swipe instead, so the arrows only show where there's a mouse.
  const arrow = `absolute top-1/2 -translate-y-1/2 rounded-full ${natural ? "hidden size-10 bg-black/55 p-0 text-lg text-white hover:bg-black/80 hover:text-white pointer-fine:inline-flex" : "bg-background/80 px-2.5 py-1 text-sm font-bold text-foreground"}`;
  if (!post.media_url) return null;
  if (post.media_type === "video") {
    return <PostVideo key={post.media_url} url={post.media_url} autoPlayInView={autoPlayInView} pauseOutOfView={pauseOutOfView} natural={natural} />;
  }

  const photos = [post.media_url, ...extraUrls];
  const current = photos[index] ?? post.media_url;
  const total = photos.length;
  const go = (by: number) => {
    setIndex((i) => (i + by + total) % total);
    // Have the one after it waiting.
    const next = photos[(index + by * 2 + total * 2) % total];
    if (next && total > 2) new Image().src = next;
  };
  const swipe = natural && total > 1 ? {
    onTouchStart: (e: React.TouchEvent) => { from.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = from.current, end = e.changedTouches[0]; from.current = null;
      if (!start || !end) return;
      const dx = end.clientX - start.x, dy = end.clientY - start.y;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    },
  } : {};

  return (
    <div className={`relative ${natural && total > 1 ? "touch-pan-y" : ""} ${natural && !ready ? "wc-feed-wait min-h-72" : ""}`} {...swipe}>
      <img
        ref={photo}
        onLoad={() => setReady(true)}
        onError={() => setReady(true)}
        src={current}
        alt={post.caption.slice(0, 120) || `Post by @${post.author.username}`}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={`${natural ? "h-auto max-h-[75dvh] object-contain" : "aspect-[4/5] object-scale-down"} w-full ${transparentPhoto || /\.(?:png|apng|webp|gif)(?:[?#]|$)/i.test(current) ? "bg-transparent" : "bg-background"}`}
      />
      {total > 1 && (
        <>
          <span className="absolute right-2 top-2 rounded-full bg-background/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-foreground">
            {index + 1} / {total}
          </span>
          <Button variant="ghost"
            type="button"
            aria-label="Previous photo"
            onClick={() => go(-1)}
            className={`left-2 ${arrow}`}
          >
            ‹
          </Button>
          <Button variant="ghost"
            type="button"
            aria-label="Next photo"
            onClick={() => go(1)}
            className={`right-2 ${arrow}`}
          >
            ›
          </Button>
          <div className={`absolute left-1/2 flex -translate-x-1/2 gap-1.5 ${natural ? "bottom-3 rounded-full bg-black/45 px-2 py-1.5" : "bottom-2"}`}>
            {photos.map((_, i) => (
              <Button variant="ghost"
                key={i}
                type="button"
                aria-label={`Photo ${i + 1}`}
                onClick={() => setIndex(i)}
                className={
                  natural ? `h-1.5 rounded-full p-0 transition-[width,background-color] duration-300 ${i === index ? "w-5 bg-white hover:bg-white" : "w-1.5 bg-white/50 hover:bg-white/80"}` :
                  i === index
                    ? "size-2 rounded-full bg-primary"
                    : "size-2 rounded-full bg-background/70"
                }
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Everybody hears the clip. Staff checking a song pass `full` to hear all of it. */
export function MusicBar({ url, title, full = false }: { url: string | null; title: string; full?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = audioRef.current;
    return () => { audio?.pause(); };
  }, [url]);
  if (!url) return null;
  return (
    <div className="mt-3 flex items-center gap-2 border border-border bg-background/60 p-2">
      <Music className="size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="truncate text-[11px] tracking-wider">{songName(title)}</p>}
        <audio key={url} ref={audioRef} src={url} controls preload="none" onTimeUpdate={(event) => { if (!full && clipEnded(event.currentTarget)) event.currentTarget.pause(); }} onPlay={(event) => {
          document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((media) => {
            if (media !== event.currentTarget) media.pause();
          });
        }} aria-label={title || "Play music"} className="h-8 w-full" />
      </div>
    </div>
  );
}

export function LikeButton({ postId, feed = false }: { postId: string; feed?: boolean }) {
  const { user } = useUser();
  const qc = useQueryClient();
  const key = ["likes", postId, user?.id ?? "anon"];
  const likes = useQuery({
    queryKey: key,
    queryFn: async () => {
      const by = (await postLikes(postId)) ?? [];
      return { count: by.length, mine: !!user && by.includes(user.id) };
    },
  });
  const toggle = useMutation({
    mutationFn: async (next: boolean) => {
      if (!user) throw new Error("signin");
      const r = !next
        ? await supabase.from("likes").delete().eq("post_id", postId).eq("user_id", user.id)
        : await supabase.from("likes").insert({ post_id: postId, user_id: user.id });
      if (r.error) throw r.error;
    },
    // The heart fills the moment you tap, and goes back if it didn't save.
    onMutate: async (next: boolean) => {
      if (!user) return undefined;
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<{ count: number; mine: boolean }>(key);
      if (before && before.mine !== next) qc.setQueryData(key, { count: Math.max(0, before.count + (next ? 1 : -1)), mine: next });
      return before;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["likes", postId] }),
    onError: (e, _next, before) => {
      if (before) qc.setQueryData(key, before);
      toast.error(
        e instanceof Error && e.message === "signin"
          ? "Sign in to like posts."
          : "Couldn't like this post.",
      );
    },
  });
  const mine = likes.data?.mine ?? false;
  return (
    <Button variant="ghost"
      type="button"
      data-like={likes.data ? "" : undefined}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate(!mine)}
      aria-pressed={mine}
      aria-label={mine ? "Unlike" : "Like"}
      className={feed ? "h-10 min-w-10 shrink-0 gap-1.5 rounded-full px-2.5 text-xs font-bold transition-[background-color,transform] active:scale-90 disabled:opacity-100 [&_svg]:size-[18px]" : "flex shrink-0 items-center gap-1 text-xs font-bold disabled:opacity-100"}
    >
      <Heart className={mine ? `size-4 fill-current text-destructive ${toggle.isIdle ? "" : "wc-like-pop"}` : "size-4"} aria-hidden />
      {feed ? likes.data?.count || null : likes.data?.count ?? 0}
    </Button>
  );
}

export function PostCard({
  post, eager, feedSound = false, showProfileBackdrop = false, masonry = false, onProfile = false,
}: {
  post: FeedPost; eager?: boolean; feedSound?: boolean; showProfileBackdrop?: boolean; masonry?: boolean;
  /** On their own page, so the card doesn't repeat who posted it. */
  onProfile?: boolean;
}) {
  const { user } = useUser();
  const qc = useQueryClient();
  const del = useServerFn(deletePost);
  const report = useServerFn(reportContent);
  const moderate = useServerFn(wc3Moderate);
  const [reporting, setReporting] = useState(false);
  const moderateAction: ModerateCallback = (request) => moderate({ data: request });
  const [reason, setReason] = useState("");
  const [burst, setBurst] = useState(0), tapped = useRef(0);
  // Two quick taps on a photo likes it. It never takes a like away.
  const doubleTap = (e: React.MouseEvent<HTMLElement>) => {
    if (!user || !(e.target instanceof HTMLImageElement)) return;
    if (e.timeStamp - tapped.current > 320) { tapped.current = e.timeStamp; return; }
    tapped.current = 0;
    setBurst((n) => n + 1);
    e.currentTarget.closest("article")?.querySelector<HTMLButtonElement>('[data-like][aria-pressed="false"]')?.click();
  };

  const remove = useMutation({
    mutationFn: () => del({ data: { id: post.id } }),
    onSuccess: () => {
      toast.success("Post deleted.");
      qc.invalidateQueries();
    },
    onError: () => toast.error("Couldn't delete this post."),
  });
  const send = useMutation({
    mutationFn: () => report({ data: { postId: post.id, reason } }),
    onSuccess: () => {
      toast.success("Thanks for keeping WONTCHANGE safe. A moderator will look at this.");
      setReporting(false);
      setReason("");
    },
    onError: () => toast.error("Couldn't send the report."),
  });

  const mine = user?.id === post.author.id;
  const name = post.author.display_name || post.author.username;
  const track = post.music_url
    ? { url: post.music_url, title: post.music_title || "Post music" }
    : post.library_music;

  const transparentPhoto = showProfileBackdrop && !!post.media_url && post.media_type !== "video";
  const addMusic = mine && user && (
          <details className="mt-2">
            <summary className="cursor-pointer text-[11px] tracking-wider text-muted-foreground">
              ADD LIBRARY MUSIC
            </summary>
            <MusicSelection
              client={supabase}
              currentUserId={user.id}
              postId={String(post.id)}
              schemaVersion="v3"
              onSelect={async () => {
                await Promise.all([
                  qc.invalidateQueries({ queryKey: ["feed"] }),
                  qc.invalidateQueries({ queryKey: ["my-posts"] }),
                ]);
              }}
            />
          </details>
        );
  return (
    <article className={`border border-border ${transparentPhoto ? "" : "bg-card"} ${masonry ? "wc-feed-card mb-4 break-inside-avoid rounded-2xl" : ""}`}>
      {feedSound || masonry ? (
        <div className={`relative ${masonry && post.media_url ? "touch-manipulation overflow-hidden rounded-t-[15px]" : ""}`} onClick={masonry ? doubleTap : undefined}>
          {burst > 0 && <Heart key={burst} aria-hidden className="wc-like-burst pointer-events-none absolute left-1/2 top-1/2 z-10 size-24 fill-white text-white" />}
          <PostMedia post={post} eager={eager} autoPlayInView={feedSound} pauseOutOfView transparentPhoto={transparentPhoto} natural={masonry} />
          {feedSound && track && (
            <div className={post.media_url ? "absolute top-2 left-2" : "px-4 pt-3"}>
              <FeedPostSound key={track.url} url={track.url} title={track.title} />
            </div>
          )}
        </div>
      ) : (
        <PostMedia post={post} eager={eager} pauseOutOfView transparentPhoto={transparentPhoto} />
      )}
      {!feedSound && (post.music_url || post.library_music) && (
        <div className={transparentPhoto ? "flow-root bg-card px-4" : "px-4"}>
          <MusicBar url={post.music_url} title={post.music_title || "Post music"} />
          {post.library_music && <MusicBar url={post.library_music.url} title={post.library_music.title || "Library music"} />}
        </div>
      )}
      {post.music_link && (
        <div className={transparentPhoto ? "flow-root bg-card px-4" : "px-4"}>
          <MusicLinkChip link={post.music_link} />
        </div>
      )}
      <div className={`p-4 ${transparentPhoto ? "bg-card" : ""} ${transparentPhoto && masonry ? "rounded-b-[15px]" : ""}`}>
        {masonry ? <>
          {!onProfile && <div className="flex items-center gap-2.5">
            <Link to="/u/$username" params={{ username: post.author.username }} className="flex min-w-0 flex-1 items-center gap-2.5">
              <ProfileAvatar src={post.author.avatar_url} name={name} className="size-10" />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5"><OwnerName userId={post.author.id} className="truncate text-sm font-bold">@{post.author.username}</OwnerName>{post.author.verified && <VerifiedBadge userId={post.author.id} className="size-3.5" />}<FitCrown userId={post.author.id} className="text-xs" /></span>
                <span className="block text-xs text-muted-foreground"><time dateTime={post.created_at} suppressHydrationWarning>{ago(post.created_at)}</time>{post.status === "pending" && ", in review"}</span>
              </span>
            </Link>
            <NearViewport minHeight={32}><FollowButton client={supabase} currentUserId={user?.id ?? null} targetUserId={post.author.id} /></NearViewport>
          </div>}
          {post.caption && <Caption text={post.caption} />}
          {onProfile && <p className="mt-1 text-xs text-muted-foreground"><time dateTime={post.created_at} suppressHydrationWarning>{ago(post.created_at)}</time>{post.status === "pending" && ", in review"}</p>}
          <NearViewport minHeight={48}>
            <FeedActions postId={String(post.id)} userId={user?.id ?? null} author={post.author} live={post.status === "published"} like={post.status === "published" ? <LikeButton postId={post.id} feed /> : null} more={<>
              <PinButton client={supabase} currentUserId={user?.id ?? null} postId={String(post.id)} />
              {mine && <PinToFeed postId={String(post.id)} userId={post.author.id} />}
              {mine ? <button type="button" disabled={remove.isPending} onClick={() => confirm("Delete this post?") && remove.mutate()} className="min-h-9 rounded-full border border-border px-4 font-bold text-destructive">Delete post</button>
                : <button type="button" aria-expanded={reporting} onClick={() => setReporting((v) => !v)} className="min-h-9 rounded-full border border-border px-4 font-bold">Report</button>}
              {!mine && <BlockButton client={supabase} currentUserId={user?.id ?? null} targetUserId={post.author.id} />}
              {!mine && <OwnerBanControl client={supabase} moderate={moderateAction} targetId={post.author.id} />}
              <ModerationDelete client={supabase} moderate={moderateAction} targetId={String(post.id)} targetKind="post" onDeleted={() => qc.invalidateQueries()} />
              {post.media_url && <BlurPost postId={String(post.id)} blur={post.blur ?? null} />}
              {addMusic}
            </>} />
          </NearViewport>
        </> : <>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Link
            to="/u/$username"
            params={{ username: post.author.username }}
            className="flex min-w-0 items-center gap-2"
          >
            <ProfileAvatar src={post.author.avatar_url} name={name} className="size-7" />
            <OwnerName userId={post.author.id} tag={false} className="truncate text-xs font-bold">@{post.author.username}</OwnerName>
            {post.author.verified && <VerifiedBadge userId={post.author.id} className="size-3.5" />}
            <FitCrown userId={post.author.id} className="text-xs" />
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            {post.status === "published" && <LikeButton postId={post.id} />}
            {post.status === "pending" && (
              <span className="text-[10px] tracking-wider text-muted-foreground">IN REVIEW</span>
            )}
            {mine ? (
              <Button variant="ghost"
                aria-label="Delete post"
                onClick={() => confirm("Delete this post?") && remove.mutate()}
                className="p-1.5 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </Button>
            ) : user ? (
              <Button variant="ghost"
                aria-label="Report post"
                onClick={() => setReporting((v) => !v)}
                className="p-1.5 text-muted-foreground hover:text-foreground"
              >
                <Flag className="size-4" />
              </Button>
            ) : null}
            {user && (
              <ModerationDelete
                client={supabase}
                moderate={moderateAction}
                targetId={String(post.id)}
                targetKind="post"
                onDeleted={() => qc.invalidateQueries()}
              />
            )}
          </div>
        </div>
        <NearViewport>
        <div className="mt-3 flex flex-wrap gap-3">
          <PinButton client={supabase} currentUserId={user?.id ?? null} postId={String(post.id)} />
          {user && post.status === "published" && <SaveToBoard postId={String(post.id)} />}
          <FollowButton
            client={supabase}
            currentUserId={user?.id ?? null}
            targetUserId={post.author.id}
          />
        </div>
        {post.caption && <Caption text={post.caption} />}
        {user && post.status === "published" && (
          <div className="mt-3 border-t border-border pt-3">
            <OutfitRating client={supabase} currentUserId={user.id} postId={String(post.id)} />
          </div>
        )}
        {post.media_url && <BlurPost postId={String(post.id)} blur={post.blur ?? null} />}
        {addMusic}
        {post.status === "published" && (
          <div className="mt-3 border-t border-border pt-3">
            <PostFeatures
              client={supabase}
              postId={String(post.id)}
              currentUserId={user?.id ?? null}
              authorId={post.author.id}
              people={[{ id: post.author.id, label: post.author.username }]}
              moderate={moderateAction}
            />
          </div>
        )}
        </NearViewport>
        </>}
        {reporting && (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) send.mutate();
            }}
          >
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-label="Report reason"
              className="w-full border border-border bg-background px-2 py-2 text-xs"
            >
              <option value="">Why are you reporting this?</option>
              <option>Involves a child or minor in an unsafe way</option>
              <option>Nudity or sexual content</option>
              <option>Private photo shared without permission</option>
              <option>Racism, sexism or hate</option>
              <option>Bullying or harassment</option>
              <option>Violence or self-harm</option>
              <option>Spam or scam</option>
            </select>
            <Button variant="ghost"
              disabled={!reason || send.isPending}
              className="w-full bg-primary py-2 text-[11px] font-bold tracking-wider text-primary-foreground disabled:opacity-40"
            >
              SEND REPORT
            </Button>
          </form>
        )}
      </div>
    </article>
  );
}
