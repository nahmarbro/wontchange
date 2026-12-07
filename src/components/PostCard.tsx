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
import { useUser } from "@/lib/session";
import { PostVideo } from "@/components/PostVideo";
import { FeedPostSound } from "@/components/FeedPostSound";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";
import { FitCrown } from "@/components/FitCrown";
import { NearViewport } from "@/components/NearViewport";
import { SaveToBoard } from "@/components/SaveToBoard";
import {
  OutfitRating,
  PinButton,
  FollowButton,
} from "@/components/wontchange-v6-social";
import {
  ModerationDelete,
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

export function PostMedia({
  post, eager, autoPlayInView, pauseOutOfView, transparentPhoto, natural = false,
}: {
  post: FeedPost; eager?: boolean; autoPlayInView?: boolean; pauseOutOfView?: boolean; transparentPhoto?: boolean; natural?: boolean;
}) {
  const [extraUrls, setExtraUrls] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!post.media_url || post.media_type === "video") return;
    let active = true;
    setExtraUrls([]);
    setIndex(0);
    const db = supabase as any;
    db.from("wc62_post_media")
      .select("storage_path, position")
      .eq("post_id", post.id)
      .order("position", { ascending: true })
      .then(async ({ data }: { data: { storage_path: string }[] | null }) => {
        if (!active || !data?.length) return;
        const signed = await Promise.all(
          data.map(async (row) => {
            const { data: s } = await supabase.storage
              .from("media")
              .createSignedUrl(row.storage_path, 3600);
            return s?.signedUrl ?? null;
          }),
        );
        if (active) setExtraUrls(signed.filter((u): u is string => !!u));
      });
    return () => {
      active = false;
    };
  }, [post.id, post.media_url, post.media_type]);

  if (!post.media_url) return null;
  if (post.media_type === "video") {
    return <PostVideo key={post.media_url} url={post.media_url} autoPlayInView={autoPlayInView} pauseOutOfView={pauseOutOfView} natural={natural} />;
  }

  const photos = [post.media_url, ...extraUrls];
  const current = photos[index] ?? post.media_url;
  const total = photos.length;

  return (
    <div className="relative">
      <img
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
            onClick={() => setIndex((i) => (i - 1 + total) % total)}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-background/80 px-2.5 py-1 text-sm font-bold text-foreground"
          >
            ‹
          </Button>
          <Button variant="ghost"
            type="button"
            aria-label="Next photo"
            onClick={() => setIndex((i) => (i + 1) % total)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-background/80 px-2.5 py-1 text-sm font-bold text-foreground"
          >
            ›
          </Button>
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
            {photos.map((_, i) => (
              <Button variant="ghost"
                key={i}
                type="button"
                aria-label={`Photo ${i + 1}`}
                onClick={() => setIndex(i)}
                className={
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

export function MusicBar({ url, title }: { url: string | null; title: string }) {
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
        {title && <p className="truncate text-[11px] tracking-wider">{title}</p>}
        <audio key={url} ref={audioRef} src={url} controls preload="none" onPlay={(event) => {
          document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((media) => {
            if (media !== event.currentTarget) media.pause();
          });
        }} aria-label={title || "Play music"} className="h-8 w-full" />
      </div>
    </div>
  );
}

export function LikeButton({ postId }: { postId: string }) {
  const { user } = useUser();
  const qc = useQueryClient();
  const key = ["likes", postId, user?.id ?? "anon"];
  const likes = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await supabase.from("likes").select("user_id").eq("post_id", postId);
      return {
        count: data?.length ?? 0,
        mine: !!user && !!data?.some((l) => l.user_id === user.id),
      };
    },
  });
  const toggle = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("signin");
      const r = likes.data?.mine
        ? await supabase.from("likes").delete().eq("post_id", postId).eq("user_id", user.id)
        : await supabase.from("likes").insert({ post_id: postId, user_id: user.id });
      if (r.error) throw r.error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["likes", postId] }),
    onError: (e) =>
      toast.error(
        e instanceof Error && e.message === "signin"
          ? "Sign in to like posts."
          : "Couldn't like this post.",
      ),
  });
  const mine = likes.data?.mine ?? false;
  return (
    <Button variant="ghost"
      type="button"
      onClick={() => toggle.mutate()}
      aria-pressed={mine}
      aria-label={mine ? "Unlike" : "Like"}
      className="flex shrink-0 items-center gap-1 text-xs font-bold"
    >
      <Heart className={mine ? "size-4 fill-current text-destructive" : "size-4"} aria-hidden />
      {likes.data?.count ?? 0}
    </Button>
  );
}

export function PostCard({
  post, eager, feedSound = false, showProfileBackdrop = false, masonry = false,
}: {
  post: FeedPost; eager?: boolean; feedSound?: boolean; showProfileBackdrop?: boolean; masonry?: boolean;
}) {
  const { user } = useUser();
  const qc = useQueryClient();
  const del = useServerFn(deletePost);
  const report = useServerFn(reportContent);
  const moderate = useServerFn(wc3Moderate);
  const [reporting, setReporting] = useState(false);
  const moderateAction: ModerateCallback = (request) => moderate({ data: request });
  const [reason, setReason] = useState("");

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
  return (
    <article className={`border border-border ${transparentPhoto ? "" : "bg-card"} ${masonry ? "mb-4 break-inside-avoid" : ""}`}>
      {feedSound ? (
        <div className="relative">
          <PostMedia post={post} eager={eager} autoPlayInView pauseOutOfView natural={masonry} />
          {track && (
            <div className={post.media_url ? "absolute top-2 left-2" : "px-4 pt-3"}>
              <FeedPostSound key={track.url} url={track.url} title={track.title} />
            </div>
          )}
        </div>
      ) : (
        <PostMedia post={post} eager={eager} pauseOutOfView transparentPhoto={transparentPhoto} natural={masonry} />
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
      <div className={transparentPhoto ? "bg-card p-4" : "p-4"}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Link
            to="/u/$username"
            params={{ username: post.author.username }}
            className="flex min-w-0 items-center gap-2"
          >
            <ProfileAvatar src={post.author.avatar_url} name={name} className="size-7" />
            <span className="truncate text-xs font-bold">@{post.author.username}</span>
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
        {mine && user && (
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
        )}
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
