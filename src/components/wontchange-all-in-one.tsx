// ============================================================================
// WONTCHANGE ALL-IN-ONE DROP-IN KIT (v5)
// Zero Lovable dependencies — imports only React.
// Existing kit styles stay inline and scoped. The optional v5 staff file adds
// only the explicitly requested phone safe-area and personal-theme controls.
// Support: wewontchange@yahoo.com
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { StaffIdentity } from "./wontchange-v5-staff";
import { hasLeaked, LEAKED } from "../lib/leaked-password";
import { cachedRole } from "../lib/role-cache";
import {
  FollowButton as FollowV6,
  FollowStats as StatsV6,
  CommentsSection as CommentsV6,
  PinButton as PinV6,
  OutfitRating as RatingV6,
  MusicSelection as MusicV6,
  LibraryAudio as AudioV6,
  MessagesPanel as ChatV6,
  MessageSpot as MessageV6,
} from "./wontchange-v6-social";
import { evaluateContextScores } from "../lib/wontchange-v6-policy";
// ---------------------------------------------------------------------------
// Standalone media-size helpers, inlined so this file needs no sibling files.
// Browser-safe: no services, credentials, or UI. Validates bytes only.
// ---------------------------------------------------------------------------
export const DEFAULT_MEDIA_LIMIT_BYTES = 50 * 1024 * 1024;

export function assertMediaSize(
  file: { size: number },
  maxBytes = DEFAULT_MEDIA_LIMIT_BYTES,
): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error("The upload limit must be a positive whole number of bytes.");
  }
  if (!Number.isSafeInteger(file.size) || file.size <= 0) {
    throw new Error("Choose a non-empty file.");
  }
  if (file.size > maxBytes) {
    throw new Error(`This file exceeds the ${maxBytes / (1024 * 1024)} MB upload limit.`);
  }
}

// Replace only the existing upload call in your posting handler; keep its UI,
// account checks, post save, bucket, path, and existing upload options unchanged.
// This is NOT a safety-check replacement: never bypass moderation to allow
// larger files; publish only after your existing checks and upload both succeed.
export async function uploadPostMedia<T>(
  file: { size: number },
  upload: () => Promise<T>,
  maxBytes = DEFAULT_MEDIA_LIMIT_BYTES,
): Promise<T> {
  assertMediaSize(file, maxBytes);
  return upload();
}

function kitError(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  )
    return error.message;
  return fallback;
}

export type SupabaseLike = any;

export interface PersonOption {
  id: string;
  label: string;
  avatarUrl?: string;
}

export interface PostSummary {
  id: string;
  imageUrl: string;
  caption?: string;
}

const EMOTICONS = [
  "\u{1F525}",
  "\u{2764}\u{FE0F}",
  "\u{1F602}",
  "\u{1F60E}",
  "\u{1F44D}",
  "\u{1F64C}",
  "\u{1F4AF}",
  "\u{1F3B5}",
  "\u{2728}",
  "\u{1F440}",
  "\u{1F91D}",
  "\u{1F62D}",
];

const boxStyle: React.CSSProperties = {
  border: "1px solid rgba(128,128,128,0.3)",
  borderRadius: 8,
  padding: 12,
  background: "rgba(18,18,18,0.92)",
  color: "#f5f5f5",
  fontSize: 13,
  boxSizing: "border-box",
};

const btnStyle: React.CSSProperties = {
  border: "1px solid rgba(255,255,255,0.28)",
  background: "transparent",
  color: "inherit",
  padding: "6px 10px",
  borderRadius: 6,
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const primaryBtnStyle: React.CSSProperties = {
  ...btnStyle,
  background: "#ffffff",
  color: "#0a0a0a",
  border: "1px solid #ffffff",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid rgba(255,255,255,0.22)",
  background: "rgba(0,0,0,0.45)",
  color: "#f5f5f5",
  padding: "7px 10px",
  borderRadius: 6,
  fontSize: 13,
  outline: "none",
  width: "100%",
  boxSizing: "border-box",
};

// ============================================================================
// 1. FOLLOWING & FOLLOWERS (Button + Live Followers / Following Counts & Lists)
// ============================================================================
function FollowButton_impl({
  supabase,
  currentUserId,
  targetUserId,
  onChange,
}: {
  supabase: SupabaseLike;
  currentUserId: string | null;
  targetUserId: string;
  onChange?: (isFollowing: boolean) => void;
}) {
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!currentUserId || currentUserId === targetUserId) return;
    let active = true;
    supabase
      .from("user_follows")
      .select("follower_id")
      .eq("follower_id", currentUserId)
      .eq("following_id", targetUserId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (active) setFollowing(Boolean(data));
      });
    return () => {
      active = false;
    };
  }, [supabase, currentUserId, targetUserId]);

  if (!currentUserId || currentUserId === targetUserId) return null;

  async function toggle() {
    if (busy) return;
    setBusy(true);
    const next = !following;
    setFollowing(next);
    const res = next
      ? await supabase
          .from("user_follows")
          .insert({ follower_id: currentUserId, following_id: targetUserId })
      : await supabase
          .from("user_follows")
          .delete()
          .eq("follower_id", currentUserId)
          .eq("following_id", targetUserId);
    if (res?.error) {
      setFollowing(!next);
    } else {
      onChange?.(next);
    }
    setBusy(false);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      style={following ? btnStyle : primaryBtnStyle}
    >
      {following ? "FOLLOWING" : "FOLLOW"}
    </button>
  );
}

function FollowStats_impl({
  supabase,
  profileUserId,
  people = [],
}: {
  supabase: SupabaseLike;
  profileUserId: string;
  people?: PersonOption[];
}) {
  const [followers, setFollowers] = useState<string[]>([]);
  const [following, setFollowing] = useState<string[]>([]);
  const [openList, setOpenList] = useState<"followers" | "following" | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("user_follows").select("follower_id").eq("following_id", profileUserId),
      supabase.from("user_follows").select("following_id").eq("follower_id", profileUserId),
    ]).then(([f1, f2]: any[]) => {
      if (!active) return;
      setFollowers((f1?.data ?? []).map((r: any) => r.follower_id));
      setFollowing((f2?.data ?? []).map((r: any) => r.following_id));
    });
    return () => {
      active = false;
    };
  }, [supabase, profileUserId]);

  const labelFor = (id: string) => people.find((p) => p.id === id)?.label ?? id.slice(0, 8);
  const activeIds =
    openList === "followers" ? followers : openList === "following" ? following : [];

  return (
    <div style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 12, fontSize: 12 }}>
        <button
          type="button"
          onClick={() => setOpenList(openList === "followers" ? null : "followers")}
          style={btnStyle}
        >
          <strong>{followers.length}</strong> Followers
        </button>
        <button
          type="button"
          onClick={() => setOpenList(openList === "following" ? null : "following")}
          style={btnStyle}
        >
          <strong>{following.length}</strong> Following
        </button>
      </div>
      {openList && (
        <div style={{ ...boxStyle, padding: 8, minWidth: 200 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginBottom: 6,
              fontSize: 11,
              opacity: 0.8,
            }}
          >
            <span>{openList.toUpperCase()}</span>
            <button
              type="button"
              onClick={() => setOpenList(null)}
              style={{ ...btnStyle, padding: "2px 6px" }}
            >
              x
            </button>
          </div>
          {activeIds.length === 0 ? (
            <div style={{ opacity: 0.6, fontSize: 12 }}>None yet.</div>
          ) : (
            activeIds.map((id) => (
              <div key={id} style={{ padding: "3px 0", fontSize: 12 }}>
                @{labelFor(id)}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. COMMENTING SYSTEM
// ============================================================================
export interface KitCommentProfile {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  verified?: boolean | null;
}

export interface StaffStyleRow {
  user_id: string;
  badge_symbol: string;
  badge_color: string;
  name_color: string;
}

function KitAvatar({
  label,
  src,
  size = 32,
}: {
  label: string;
  src?: string | null;
  size?: number;
}) {
  const common: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: "50%",
    flexShrink: 0,
    border: "1px solid rgba(128,128,128,0.35)",
    boxSizing: "border-box",
  };
  if (src)
    return (
      <img
        src={src}
        alt={`${label}'s profile picture`}
        loading="lazy"
        style={{ ...common, objectFit: "cover", display: "block" }}
      />
    );
  return (
    <span
      aria-label={`${label}'s profile picture`}
      style={{
        ...common,
        display: "inline-grid",
        placeItems: "center",
        fontSize: Math.max(11, size * 0.38),
        fontWeight: 700,
      }}
    >
      {label.replace(/^@/, "").charAt(0).toUpperCase() || "?"}
    </span>
  );
}

function CommentsSection_impl({
  supabase,
  postId,
  currentUserId,
  people = [],
}: {
  supabase: SupabaseLike;
  postId: string;
  currentUserId: string | null;
  people?: PersonOption[];
}) {
  const [comments, setComments] = useState<
    Array<{ id: string; user_id: string; body: string; created_at: string }>
  >([]);
  const [profiles, setProfiles] = useState<Record<string, KitCommentProfile>>({});
  const [staffStyles, setStaffStyles] = useState<Record<string, StaffStyleRow>>({});
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const generation = useRef(0);

  async function load(version = generation.current) {
    try {
      const { data, error: err } = await supabase
        .from("post_comments")
        .select("id, user_id, body, created_at")
        .eq("post_id", String(postId))
        .order("created_at", { ascending: true });
      if (version !== generation.current) return;
      if (err) throw err;
      const blockedIds = currentUserId ? await getBlockedUserIds(supabase, currentUserId) : [];
      const visible = (data ?? []).filter(
        (c: { user_id: string }) => !blockedIds.includes(c.user_id),
      );
      const ids = [...new Set<string>(visible.map((c: { user_id: string }) => c.user_id))];
      let profileMap: Record<string, KitCommentProfile> = {};
      let styleMap: Record<string, StaffStyleRow> = {};
      if (ids.length) {
        // One batched profile read and one batched staff-style read per refresh.
        const [profileResult, styleResult] = await Promise.all([
          supabase
            .from("profiles")
            .select("id, username, display_name, avatar_url, verified")
            .in("id", ids),
          supabase
            .from("wc5_staff_styles")
            .select("user_id, badge_symbol, badge_color, name_color")
            .in("user_id", ids),
        ]);
        if (profileResult.error) throw profileResult.error;
        const resolvedProfiles = await Promise.all(
          (profileResult.data ?? []).map(async (p: KitCommentProfile) => {
            if (!p.avatar_url || /^https?:\/\//i.test(p.avatar_url)) return p;
            try {
              const { data, error } = await supabase.storage
                .from("avatars")
                .createSignedUrl(p.avatar_url, 3600);
              return { ...p, avatar_url: error ? null : (data?.signedUrl ?? null) };
            } catch {
              return { ...p, avatar_url: null };
            }
          }),
        );
        profileMap = Object.fromEntries(resolvedProfiles.map((p: KitCommentProfile) => [p.id, p]));
        // Staff styling is optional; profile names and avatars still work if its read fails.
        styleMap = Object.fromEntries(
          (styleResult.data ?? []).map((s: StaffStyleRow) => [s.user_id, s]),
        );
      }
      if (version !== generation.current) return;
      setComments(visible);
      setProfiles(profileMap);
      setStaffStyles(styleMap);
      setError("");
    } catch (err) {
      if (version === generation.current)
        setError(kitError(err, "Comments could not load. Try Refresh."));
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    const version = ++generation.current;
    setComments([]);
    setProfiles({});
    setStaffStyles({});
    setLoading(true);
    setError("");
    void load(version);
    const channel = supabase
      .channel?.(`wc-comments-${postId}-${version}`)
      ?.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_comments", filter: `post_id=eq.${postId}` },
        () => void load(version),
      )
      ?.subscribe();
    const identityChanged = () => {
      void load(version);
    };
    window.addEventListener("wc5:identity-changed", identityChanged);
    return () => {
      generation.current++;
      window.removeEventListener("wc5:identity-changed", identityChanged);
      if (channel) void supabase.removeChannel?.(channel);
    };
  }, [supabase, postId, currentUserId]);

  function identityFor(userId: string) {
    const profile = profiles[userId];
    const fallback = people.find((p) => p.id === userId);
    const username = profile?.username || fallback?.label.replace(/^@/, "") || "member";
    return {
      username,
      avatarUrl: profile?.avatar_url || fallback?.avatarUrl || null,
      href: profile?.username ? `/u/${encodeURIComponent(profile.username)}` : undefined,
    };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    const text = draft.trim();
    if (!currentUserId) return setError("Sign in to comment.");
    if (!text || text.length > 280) return setError("Comment must be 1-280 characters.");
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { error: err } = await supabase
        .from("post_comments")
        .insert({ post_id: String(postId), user_id: currentUserId, body: text });
      if (err) throw err;
      setDraft("");
      await load();
    } catch (err) {
      setError(kitError(err, "Comment could not be posted."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { error: err } = await supabase.from("post_comments").delete().eq("id", id);
      if (err) throw err;
      await load();
    } catch (err) {
      setError(kitError(err, "Comment could not be deleted."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <section aria-label="Post comments" style={boxStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
        <strong>COMMENTS ({comments.length})</strong>
        <button type="button" onClick={() => void load()} disabled={busy} style={btnStyle}>
          Refresh
        </button>
      </div>
      <div
        aria-live="polite"
        style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 10 }}
      >
        {loading ? (
          <div>Loading comments…</div>
        ) : comments.length === 0 && !error ? (
          <div>No comments yet.</div>
        ) : null}
        {comments.map((c) => {
          const identity = identityFor(c.user_id);
          return (
            <div
              key={c.id}
              style={{
                display: "grid",
                gridTemplateColumns: "32px minmax(0,1fr) auto",
                alignItems: "start",
                gap: 8,
                fontSize: 12,
              }}
            >
              {identity.href ? (
                <a
                  href={identity.href}
                  aria-label={`Open @${identity.username}'s profile`}
                  style={{ flexShrink: 0 }}
                >
                  <KitAvatar label={identity.username} src={identity.avatarUrl} />
                </a>
              ) : (
                <KitAvatar label={identity.username} src={identity.avatarUrl} />
              )}
              <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                <StaffIdentity
                  supabase={supabase}
                  userId={c.user_id}
                  label={`@${identity.username}`}
                  {...(identity.href ? { href: identity.href } : {})}
                  staffStyle={staffStyles[c.user_id] ?? null}
                  skipLoad
                  textStyle={{ fontWeight: 700 }}
                />
                <span style={{ display: "block", marginTop: 3 }}>{c.body}</span>
              </div>
              {currentUserId === c.user_id ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(c.id)}
                  style={{ ...btnStyle, flexShrink: 0 }}
                >
                  Delete
                </button>
              ) : (
                <span />
              )}
            </div>
          );
        })}
      </div>
      {currentUserId ? (
        <form
          onSubmit={submit}
          style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 6 }}
        >
          <input
            aria-label="Comment"
            value={draft}
            maxLength={280}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a comment..."
            style={{ ...inputStyle, minWidth: 0 }}
          />
          <button
            type="submit"
            disabled={busy}
            style={{ ...primaryBtnStyle, whiteSpace: "normal" }}
          >
            {busy ? "Posting…" : "Post comment"}
          </button>
        </form>
      ) : (
        <div>Sign in to comment.</div>
      )}
      {error && (
        <div role="alert" style={{ fontSize: 12, marginTop: 6 }}>
          {error}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 3. PINNING SYSTEM (Pin Button for Posts + Profile POSTS | PIN BOARD Tabs)
// ============================================================================
function PinButton_impl({
  supabase,
  currentUserId,
  postId,
}: {
  supabase: SupabaseLike;
  currentUserId: string | null;
  postId: string;
}) {
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!currentUserId) return;
    let active = true;
    supabase
      .from("profile_pins")
      .select("post_id")
      .eq("user_id", currentUserId)
      .eq("post_id", String(postId))
      .maybeSingle()
      .then(({ data }: any) => {
        if (active) setPinned(Boolean(data));
      });
    return () => {
      active = false;
    };
  }, [supabase, currentUserId, postId]);

  if (!currentUserId) return null;

  async function toggle() {
    const next = !pinned;
    setPinned(next);
    const res = next
      ? await supabase
          .from("profile_pins")
          .insert({ user_id: currentUserId, post_id: String(postId) })
      : await supabase
          .from("profile_pins")
          .delete()
          .eq("user_id", currentUserId)
          .eq("post_id", String(postId));
    if (res?.error) setPinned(!next);
  }

  return (
    <button type="button" onClick={toggle} style={pinned ? primaryBtnStyle : btnStyle}>
      {pinned ? "PINNED" : "PIN"}
    </button>
  );
}

function ProfilePostsAndPinBoard_impl({
  supabase,
  profileUserId,
  currentUserId,
  userPosts,
  allPosts,
}: {
  supabase: SupabaseLike;
  profileUserId: string;
  currentUserId: string | null;
  userPosts: PostSummary[];
  allPosts: PostSummary[];
}) {
  const [tab, setTab] = useState<"posts" | "pins">("posts");
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const isOwn = currentUserId === profileUserId;

  useEffect(() => {
    let active = true;
    supabase
      .from("profile_pins")
      .select("post_id")
      .eq("user_id", profileUserId)
      .order("created_at", { ascending: false })
      .then(({ data }: any) => {
        if (active) setPinnedIds((data ?? []).map((r: any) => String(r.post_id)));
      });
    return () => {
      active = false;
    };
  }, [supabase, profileUserId]);

  const pinnedPosts = useMemo(
    () =>
      pinnedIds
        .map((id) => allPosts.find((p) => String(p.id) === id))
        .filter(Boolean) as PostSummary[],
    [pinnedIds, allPosts],
  );

  async function unpin(postId: string) {
    await supabase
      .from("profile_pins")
      .delete()
      .eq("user_id", profileUserId)
      .eq("post_id", String(postId));
    setPinnedIds((prev) => prev.filter((id) => id !== String(postId)));
  }

  const items = tab === "posts" ? userPosts : pinnedPosts;

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => setTab("posts")}
          style={tab === "posts" ? primaryBtnStyle : btnStyle}
        >
          POSTS ({userPosts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("pins")}
          style={tab === "pins" ? primaryBtnStyle : btnStyle}
        >
          PIN BOARD ({pinnedPosts.length})
        </button>
      </div>
      {items.length === 0 ? (
        <div style={{ opacity: 0.6, fontSize: 12 }}>
          {tab === "posts" ? "No posts yet." : "No pinned outfits yet."}
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
            gap: 10,
          }}
        >
          {items.map((p) => (
            <div
              key={p.id}
              style={{
                position: "relative",
                border: "1px solid rgba(128,128,128,0.25)",
                borderRadius: 6,
                overflow: "hidden",
              }}
            >
              <img
                src={p.imageUrl}
                alt={p.caption ?? "Fit"}
                style={{ width: "100%", aspectRatio: "4/5", objectFit: "cover", display: "block" }}
              />
              {tab === "pins" && isOwn && (
                <button
                  type="button"
                  onClick={() => unpin(p.id)}
                  style={{
                    ...btnStyle,
                    position: "absolute",
                    top: 6,
                    right: 6,
                    background: "rgba(0,0,0,0.75)",
                  }}
                >
                  UNPIN
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. LIVE CHAT ROOM (1-on-1 DMs + Mutual-Friend Group Chats + Emoticons + Voice)
// ============================================================================
function LibraryAudio_impl({
  supabase,
  bucket,
  path,
}: {
  supabase: SupabaseLike;
  bucket: string;
  path: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    supabase.storage
      .from(bucket)
      .createSignedUrl(path, 3600)
      .then(({ data }: any) => {
        if (active && data?.signedUrl) setUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [supabase, bucket, path]);
  if (!url) return <span style={{ fontSize: 11, opacity: 0.6 }}>Loading audio...</span>;
  return <audio controls src={url} style={{ height: 32, maxWidth: "100%" }} />;
}

function ChatRoomPanel_impl({
  supabase,
  currentUserId,
  people,
  onClose,
}: {
  supabase: SupabaseLike;
  currentUserId: string;
  people: PersonOption[];
  onClose?: () => void;
}) {
  const [chats, setChats] = useState<Array<{ id: string; kind: string; title: string }>>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<
    Array<{
      id: string;
      sender_id: string;
      body: string;
      voice_path?: string;
      voice_seconds?: number;
      created_at: string;
    }>
  >([]);
  const [draft, setDraft] = useState("");
  const [showNew, setShowNew] = useState<"direct" | "group" | null>(null);
  const [groupTitle, setGroupTitle] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [mutualIds, setMutualIds] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [status, setStatus] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const startedAtRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const labelFor = (id: string) => people.find((p) => p.id === id)?.label ?? id.slice(0, 8);
  const avatarFor = (id: string) => people.find((p) => p.id === id)?.avatarUrl;
  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  function AvatarCircle({ label, src, size = 28 }: { label: string; src?: string; size?: number }) {
    if (src) {
      return (
        <img
          src={src}
          alt={label}
          style={{
            width: size,
            height: size,
            borderRadius: "50%",
            objectFit: "cover",
            flexShrink: 0,
          }}
        />
      );
    }
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          background: "rgba(255,255,255,0.16)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: Math.max(10, Math.round(size * 0.42)),
          fontWeight: 700,
          flexShrink: 0,
          textTransform: "uppercase",
        }}
      >
        {label.slice(0, 1)}
      </div>
    );
  }

  async function loadChats() {
    const { data } = await supabase
      .from("wc3_chats")
      .select("id, kind, title")
      .order("created_at", { ascending: false });
    const list = data ?? [];
    setChats(list);
    if (!activeChatId && list[0]) setActiveChatId(list[0].id);
  }

  async function loadMessages(chatId: string) {
    const { data } = await supabase
      .from("wc3_messages")
      .select("id, sender_id, body, voice_path, voice_seconds, created_at")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });
    setMessages(data ?? []);
  }

  useEffect(() => {
    loadChats();
    Promise.all([
      supabase.from("user_follows").select("following_id").eq("follower_id", currentUserId),
      supabase.from("user_follows").select("follower_id").eq("following_id", currentUserId),
    ]).then(([a, b]: any[]) => {
      const followingSet = new Set((a?.data ?? []).map((r: any) => r.following_id));
      const mutuals = (b?.data ?? [])
        .map((r: any) => r.follower_id)
        .filter((id: string) => followingSet.has(id));
      setMutualIds(mutuals);
    });
  }, [supabase, currentUserId]);

  useEffect(() => {
    if (!activeChatId) return;
    loadMessages(activeChatId);
    // Live Realtime subscription + 4s fallback poll
    const channel = supabase
      .channel?.(`wc3-room-${activeChatId}`)
      ?.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "wc3_messages",
          filter: `chat_id=eq.${activeChatId}`,
        },
        (payload: any) => {
          if (payload?.new) {
            setMessages((prev) =>
              prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new],
            );
          }
        },
      )
      ?.subscribe();
    const timer = window.setInterval(() => loadMessages(activeChatId), 4000);
    return () => {
      window.clearInterval(timer);
      if (channel && supabase.removeChannel) supabase.removeChannel(channel);
    };
  }, [supabase, activeChatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function createRoom() {
    setStatus("");
    if (showNew === "direct" && selectedIds.length !== 1)
      return setStatus("Pick 1 person for a DM.");
    if (showNew === "group" && selectedIds.length < 2)
      return setStatus("Pick at least 2 mutual friends.");
    const title =
      showNew === "group" ? groupTitle.trim() || "Group Chat" : labelFor(selectedIds[0] ?? "");
    const { data, error } = await supabase.rpc("wc3_create_chat", {
      p_kind: showNew,
      p_title: title,
      p_member_ids: selectedIds,
    });
    if (error) return setStatus(error.message);
    setShowNew(null);
    setSelectedIds([]);
    setGroupTitle("");
    await loadChats();
    if (data) setActiveChatId(data);
  }

  async function toggleRecord() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      startedAtRef.current = Date.now();
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const secs = Math.min(
          60,
          Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
        );
        setVoiceBlob(new Blob(chunks, { type: "audio/webm" }));
        setVoiceSeconds(secs);
      };
      rec.start();
      setRecording(true);
      window.setTimeout(() => {
        if (rec.state === "recording") rec.stop();
        setRecording(false);
      }, 60000);
    } catch {
      setStatus("Microphone access denied.");
    }
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChatId) return;
    const text = draft.trim();
    if (!text && !voiceBlob) return;
    let voicePath: string | null = null;
    if (voiceBlob) {
      const path = `${currentUserId}/${Date.now()}.webm`;
      const up = await supabase.storage.from("wc3-voice").upload(path, voiceBlob);
      if (up?.error) return setStatus(up.error.message);
      voicePath = path;
    }
    const { error } = await supabase.rpc("wc3_send", {
      p_chat_id: activeChatId,
      p_body: text,
      p_voice_path: voicePath,
      p_voice_seconds: voicePath ? voiceSeconds : null,
    });
    if (error) return setStatus(error.message);
    setDraft("");
    setVoiceBlob(null);
    setVoiceSeconds(0);
    loadMessages(activeChatId);
  }

  const baseCandidates =
    showNew === "group"
      ? people.filter((p) => p.id !== currentUserId && mutualIds.includes(p.id))
      : people.filter((p) => p.id !== currentUserId);
  const candidateList = peopleQuery.trim()
    ? baseCandidates.filter((p) => p.label.toLowerCase().includes(peopleQuery.trim().toLowerCase()))
    : baseCandidates;

  return (
    <div
      style={{
        ...boxStyle,
        display: "grid",
        gridTemplateColumns: "200px 1fr",
        gap: 12,
        minHeight: 460,
        maxWidth: 780,
        borderRadius: 14,
      }}
    >
      {/* Left Rooms Sidebar */}
      <div
        style={{
          borderRight: "1px solid rgba(255,255,255,0.14)",
          paddingRight: 10,
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 13 }}>Messages</strong>
          {onClose && (
            <button type="button" onClick={onClose} style={{ ...btnStyle, padding: "2px 6px" }}>
              x
            </button>
          )}
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            type="button"
            onClick={() => {
              setShowNew("direct");
              setSelectedIds([]);
              setPeopleQuery("");
            }}
            style={{ ...btnStyle, flex: 1, fontSize: 11, borderRadius: 999 }}
          >
            + New DM
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNew("group");
              setSelectedIds([]);
              setPeopleQuery("");
            }}
            style={{ ...btnStyle, flex: 1, fontSize: 11, borderRadius: 999 }}
          >
            + Group
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, overflowY: "auto" }}>
          {chats.length === 0 && <div style={{ opacity: 0.6, fontSize: 11 }}>No rooms yet.</div>}
          {chats.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setShowNew(null);
                setActiveChatId(c.id);
              }}
              style={{
                ...(activeChatId === c.id ? primaryBtnStyle : btnStyle),
                display: "flex",
                alignItems: "center",
                gap: 8,
                borderRadius: 10,
                textAlign: "left",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              <AvatarCircle label={c.title || "C"} size={24} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                {c.kind === "group" ? c.title || "Group" : c.title || "Direct Chat"}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Right Instagram-Style Live Chat Room */}
      <div style={{ display: "flex", flexDirection: "column", minHeight: 430 }}>
        {showNew ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong>
              {showNew === "group" ? "New Group Chat (Mutual Friends Only)" : "New Direct Message"}
            </strong>
            <input
              value={peopleQuery}
              onChange={(e) => setPeopleQuery(e.target.value)}
              placeholder="Search people..."
              style={{ ...inputStyle, borderRadius: 999 }}
            />
            {showNew === "group" && (
              <input
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Group room name..."
                style={inputStyle}
              />
            )}
            <div
              style={{
                maxHeight: 220,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              {candidateList.length === 0 && (
                <div style={{ opacity: 0.65, fontSize: 12 }}>
                  {showNew === "group"
                    ? "Follow each other first to create a group chat."
                    : "No people available."}
                </div>
              )}
              {candidateList.map((p) => {
                const checked = selectedIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        if (showNew === "direct") setSelectedIds(checked ? [] : [p.id]);
                        else
                          setSelectedIds(
                            checked
                              ? selectedIds.filter((x) => x !== p.id)
                              : [...selectedIds, p.id],
                          );
                      }}
                    />
                    <AvatarCircle
                      label={p.label}
                      {...(p.avatarUrl ? { src: p.avatarUrl } : {})}
                      size={24}
                    />
                    @{p.label}
                  </label>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={createRoom}
                style={{ ...primaryBtnStyle, borderRadius: 999 }}
              >
                Start Chat
              </button>
              <button
                type="button"
                onClick={() => setShowNew(null)}
                style={{ ...btnStyle, borderRadius: 999 }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : !activeChatId ? (
          <div style={{ opacity: 0.65, margin: "auto" }}>
            Select a room or start a new DM / Group Chat.
          </div>
        ) : (
          <>
            {/* Instagram-style Room Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                paddingBottom: 10,
                marginBottom: 10,
                borderBottom: "1px solid rgba(255,255,255,0.14)",
              }}
            >
              <AvatarCircle label={activeChat?.title || "C"} size={32} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  {activeChat?.title || "Chat Room"}
                </div>
                <div style={{ fontSize: 11, opacity: 0.6 }}>
                  {activeChat?.kind === "group" ? "Group Chat" : "Direct Message"}
                </div>
              </div>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                paddingBottom: 8,
              }}
            >
              {messages.map((m) => {
                const mine = m.sender_id === currentUserId;
                const avatarUrl = avatarFor(m.sender_id);
                return (
                  <div
                    key={m.id}
                    style={{
                      display: "flex",
                      alignItems: "flex-end",
                      gap: 8,
                      alignSelf: mine ? "flex-end" : "flex-start",
                      maxWidth: "82%",
                    }}
                  >
                    {!mine && (
                      <AvatarCircle
                        label={labelFor(m.sender_id)}
                        {...(avatarUrl ? { src: avatarUrl } : {})}
                        size={24}
                      />
                    )}
                    <div>
                      {!mine && (
                        <div style={{ fontSize: 10, opacity: 0.6, marginBottom: 2 }}>
                          @{labelFor(m.sender_id)}
                        </div>
                      )}
                      <div
                        style={{
                          padding: "9px 14px",
                          borderRadius: 18,
                          background: mine ? "#3797f0" : "rgba(255,255,255,0.14)",
                          color: "#ffffff",
                          fontSize: 13,
                          lineHeight: 1.35,
                        }}
                      >
                        {m.body && <div>{m.body}</div>}
                        {m.voice_path && (
                          <LibraryAudio
                            supabase={supabase}
                            bucket="wc3-voice"
                            path={m.voice_path}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Emoticons */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
              {EMOTICONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setDraft((d) => d + em)}
                  style={{ ...btnStyle, padding: "2px 6px" }}
                >
                  {em}
                </button>
              ))}
            </div>

            {voiceBlob && (
              <div
                style={{
                  fontSize: 11,
                  marginBottom: 6,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>Voice note ready ({voiceSeconds}s)</span>
                <button
                  type="button"
                  onClick={() => setVoiceBlob(null)}
                  style={{ ...btnStyle, padding: "2px 6px" }}
                >
                  Discard
                </button>
              </div>
            )}

            <form onSubmit={sendMessage} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button
                type="button"
                onClick={toggleRecord}
                style={{ ...(recording ? primaryBtnStyle : btnStyle), borderRadius: 999 }}
              >
                {recording ? "Stop" : "Voice"}
              </button>
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Message..."
                style={{ ...inputStyle, borderRadius: 999 }}
              />
              <button type="submit" style={{ ...primaryBtnStyle, borderRadius: 999 }}>
                Send
              </button>
            </form>
          </>
        )}
        {status && <div style={{ color: "#f87171", fontSize: 11, marginTop: 6 }}>{status}</div>}
      </div>
    </div>
  );
}

function ChatRoomButton_impl({
  supabase,
  currentUserId,
  people,
}: {
  supabase: SupabaseLike;
  currentUserId: string;
  people: PersonOption[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((v) => !v)} style={btnStyle}>
        Messages
      </button>
      {open && (
        <div
          style={{
            position: "fixed",
            right: 16,
            bottom: 64,
            zIndex: 9999,
            width: "min(94vw, 720px)",
          }}
        >
          <ChatRoomPanel
            supabase={supabase}
            currentUserId={currentUserId}
            people={people}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </>
  );
}

// ============================================================================
// 5. SHARED MUSIC LIBRARY & SELECTION
// ============================================================================
function MusicSelection_impl({
  supabase,
  currentUserId,
  postId,
  onSelect,
  maxUploadBytes = DEFAULT_MEDIA_LIMIT_BYTES,
  schemaVersion = "v4",
}: {
  supabase: SupabaseLike;
  currentUserId: string;
  postId?: string;
  onSelect?: (track: { id: string; title: string; artist: string; storage_path: string }) => void;
  maxUploadBytes?: number;
  schemaVersion?: "v3" | "v4";
}) {
  const [rights, setRights] = useState(false);
  const [tracks, setTracks] = useState<
    Array<{ id: string; title: string; artist: string; storage_path: string }>
  >([]);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const uploading = useRef(false);
  const confirming = useRef(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Track | null>(null);

  async function load() {
    try {
      const { data, error } = await supabase
        .from("wc3_tracks")
        .select("id, title, artist, storage_path")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setTracks(data ?? []);
    } catch (error) {
      setMsg(kitError(error, "Music library could not load."));
    }
  }

  useEffect(() => {
    load();
  }, [supabase]);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (uploading.current) return;
    if (!file || !title.trim()) return setMsg("Add a title and audio file.");
    if (!rights) return setMsg("Confirm you have permission to share this audio.");
    if (!currentUserId) return setMsg("Sign in to publish music.");
    uploading.current = true;
    setBusy(true);
    setMsg("");
    let uploadedPath: string | null = null;
    try {
      assertMediaSize(file, maxUploadBytes);
      const path = `${currentUserId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const up = await supabase.storage.from("wc3-music").upload(path, file);
      if (up?.error) throw up.error;
      uploadedPath = path;
      const { error } = await supabase.from("wc3_tracks").insert({
        ...(schemaVersion === "v3"
          ? { uploader_id: currentUserId, rights_confirmed: true }
          : { uploaded_by: currentUserId }),
        title: title.trim(),
        artist: artist.trim(),
        storage_path: path,
      });
      if (error) throw error;
      uploadedPath = null;
      setTitle("");
      setArtist("");
      setFile(null);
      setRights(false);
      setMsg("Added to shared library.");
      await load();
    } catch (error) {
      if (uploadedPath) {
        try {
          await supabase.storage.from("wc3-music").remove([uploadedPath]);
        } catch {
          /* owner can clean orphaned upload */
        }
      }
      setMsg(kitError(error, "Upload failed. Please try again."));
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  async function confirmSelection() {
    if (!selected || confirming.current) return;
    if (!currentUserId) return setMsg("Sign in to select music.");
    if (!postId && !onSelect)
      return setMsg(
        "This music spot must be connected to your post composer before it can save a song.",
      );
    confirming.current = true;
    setBusy(true);
    setMsg("");
    try {
      if (postId) {
        const { error } = await supabase.from("wc3_post_music").upsert({
          post_id: String(postId),
          track_id: selected.id,
          ...(schemaVersion === "v3" ? {} : { selected_by: currentUserId }),
        });
        if (error) throw error;
      }
      await onSelect?.(selected);
      setMsg(`Confirmed: ${selected.title}`);
      setSelected(null);
    } catch (error) {
      setMsg(kitError(error, "Song could not be saved. Try again."));
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  }

  return (
    <div style={boxStyle}>
      <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>SHARED MUSIC LIBRARY</div>
      <form onSubmit={upload} style={{ display: "grid", gap: 6, marginBottom: 10 }}>
        <input
          aria-label="Track title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Track title"
          style={inputStyle}
        />
        <input
          aria-label="Artist"
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          placeholder="Artist"
          style={inputStyle}
        />
        <input
          aria-label="Audio file"
          type="file"
          accept="audio/*"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />I
          have permission to share this audio
        </label>
        <button
          type="submit"
          disabled={busy || !file || !title.trim() || !rights}
          style={primaryBtnStyle}
        >
          {busy ? "Saving…" : "Confirm library post"}
        </button>
      </form>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          maxHeight: 180,
          overflowY: "auto",
        }}
      >
        {tracks.map((t) => (
          <div
            key={t.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span style={{ fontSize: 12 }}>
              {t.title}
              {t.artist ? ` - ${t.artist}` : ""}
            </span>
            <button
              type="button"
              disabled={busy}
              aria-pressed={selected?.id === t.id}
              onClick={() => {
                setSelected(t);
                setMsg("");
              }}
              style={btnStyle}
            >
              Use
            </button>
          </div>
        ))}
      </div>
      {selected && (
        <div
          style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 8 }}
        >
          <span>{selected.title}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirmSelection()}
            style={primaryBtnStyle}
          >
            Confirm music
          </button>
          <button type="button" disabled={busy} onClick={() => setSelected(null)} style={btnStyle}>
            Cancel
          </button>
        </div>
      )}
      {msg && (
        <div role="status" style={{ fontSize: 12, marginTop: 6 }}>
          {msg}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 6. OUTFIT / PHOTO RATING (0-10)
// ============================================================================
function OutfitRating_impl({
  supabase,
  currentUserId,
  postId,
}: {
  supabase: SupabaseLike;
  currentUserId: string | null;
  postId: string;
}) {
  const [rows, setRows] = useState<Array<{ user_id: string; score: number }>>([]);
  const [score, setScore] = useState(8);

  async function load() {
    const { data } = await supabase
      .from("wc3_ratings")
      .select("user_id, score")
      .eq("post_id", String(postId));
    const list = data ?? [];
    setRows(list);
    const mine = list.find((r: any) => r.user_id === currentUserId);
    if (mine) setScore(mine.score);
  }

  useEffect(() => {
    load();
  }, [supabase, postId, currentUserId]);

  const avg = rows.length ? (rows.reduce((s, r) => s + r.score, 0) / rows.length).toFixed(1) : "-";

  async function save() {
    if (!currentUserId) return;
    await supabase
      .from("wc3_ratings")
      .upsert({ post_id: String(postId), user_id: currentUserId, score });
    load();
  }

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12 }}>
      <span>
        Fit Rating: <strong>{avg}/10</strong> ({rows.length})
      </span>
      {currentUserId && (
        <>
          <input
            type="range"
            min={0}
            max={10}
            value={score}
            onChange={(e) => setScore(Number(e.target.value))}
          />
          <span>{score}/10</span>
          <button type="button" onClick={save} style={btnStyle}>
            Rate
          </button>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 7. PROFILE PROFESSIONS, BUSINESS & INTERESTS (Below Name)
// ============================================================================
function ProfileRoleTags_impl({
  supabase,
  profileUserId,
  currentUserId,
}: {
  supabase: SupabaseLike;
  profileUserId: string;
  currentUserId: string | null;
}) {
  const [profession, setProfession] = useState("");
  const [business, setBusiness] = useState("");
  const [interests, setInterests] = useState("");
  const [editing, setEditing] = useState(false);
  const isOwn = currentUserId === profileUserId;

  useEffect(() => {
    supabase
      .from("profile_details")
      .select("profession, business, interests")
      .eq("user_id", profileUserId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (data) {
          setProfession(data.profession ?? "");
          setBusiness(data.business ?? "");
          setInterests((data.interests ?? []).join(", "));
        }
      });
  }, [supabase, profileUserId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const arr = interests
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await supabase
      .from("profile_details")
      .upsert({ user_id: profileUserId, profession, business, interests: arr });
    setEditing(false);
  }

  if (editing) {
    return (
      <form onSubmit={save} style={{ ...boxStyle, display: "grid", gap: 6, maxWidth: 320 }}>
        <input
          value={profession}
          onChange={(e) => setProfession(e.target.value)}
          placeholder="Profession / Work"
          style={inputStyle}
        />
        <input
          value={business}
          onChange={(e) => setBusiness(e.target.value)}
          placeholder="Business / Brand"
          style={inputStyle}
        />
        <input
          value={interests}
          onChange={(e) => setInterests(e.target.value)}
          placeholder="Interests (comma separated)"
          style={inputStyle}
        />
        <div style={{ display: "flex", gap: 6 }}>
          <button type="submit" style={primaryBtnStyle}>
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} style={btnStyle}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div style={{ fontSize: 12, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
      {profession && <span style={btnStyle}>{profession}</span>}
      {business && <span style={btnStyle}>{business}</span>}
      {interests
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((tag) => (
          <span key={tag} style={{ ...btnStyle, opacity: 0.85 }}>
            {tag}
          </span>
        ))}
      {isOwn && (
        <button type="button" onClick={() => setEditing(true)} style={btnStyle}>
          Edit Info
        </button>
      )}
    </div>
  );
}

// ============================================================================
// 8. SETTINGS, ACCOUNT DELETION & SUPPORT (wewontchange@yahoo.com)
// ============================================================================
function AccountSettingsPanel_impl({
  supabase,
  currentUserId,
  onClose,
}: {
  supabase: SupabaseLike;
  currentUserId: string;
  onClose?: () => void;
}) {
  const [allowDms, setAllowDms] = useState("everyone");
  const [privatePins, setPrivatePins] = useState(false);
  const [emailNotifs, setEmailNotifs] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabase
      .from("user_settings")
      .select("*")
      .eq("user_id", currentUserId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (data) {
          setAllowDms(data.allow_dms_from ?? "everyone");
          setPrivatePins(Boolean(data.private_pin_board));
          setEmailNotifs(Boolean(data.email_notifications));
        }
      });
  }, [supabase, currentUserId]);

  async function save() {
    await supabase.from("user_settings").upsert({
      user_id: currentUserId,
      allow_dms_from: allowDms,
      private_pin_board: privatePins,
      email_notifications: emailNotifs,
    });
    setMsg("Settings saved.");
  }

  async function requestDelete() {
    if (confirmDelete.trim().toUpperCase() !== "DELETE") return setMsg('Type "DELETE" to confirm.');
    await supabase
      .from("account_deletion_requests")
      .insert({ user_id: currentUserId, reason: "User requested" });
    setMsg("Account deletion requested.");
  }

  return (
    <div style={{ ...boxStyle, display: "grid", gap: 10, maxWidth: 360 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong>SETTINGS</strong>
        {onClose && (
          <button type="button" onClick={onClose} style={{ ...btnStyle, padding: "2px 6px" }}>
            x
          </button>
        )}
      </div>
      <label style={{ fontSize: 12 }}>
        Allow DMs from:
        <select
          value={allowDms}
          onChange={(e) => setAllowDms(e.target.value)}
          style={{ ...inputStyle, marginTop: 4 }}
        >
          <option value="everyone">Everyone</option>
          <option value="following">People I follow</option>
          <option value="nobody">Nobody</option>
        </select>
      </label>
      <label style={{ display: "flex", gap: 8, fontSize: 12 }}>
        <input
          type="checkbox"
          checked={privatePins}
          onChange={(e) => setPrivatePins(e.target.checked)}
        />
        Private Pin Board
      </label>
      <label style={{ display: "flex", gap: 8, fontSize: 12 }}>
        <input
          type="checkbox"
          checked={emailNotifs}
          onChange={(e) => setEmailNotifs(e.target.checked)}
        />
        Email Notifications
      </label>
      <button type="button" onClick={save} style={primaryBtnStyle}>
        Save Settings
      </button>
      <a
        href="mailto:wewontchange@yahoo.com?subject=WONTCHANGE%20Support"
        style={{ ...btnStyle, textAlign: "center", textDecoration: "none" }}
      >
        Contact Support (wewontchange@yahoo.com)
      </a>
      <div
        style={{
          borderTop: "1px solid rgba(255,255,255,0.14)",
          paddingTop: 8,
          display: "grid",
          gap: 6,
        }}
      >
        <div style={{ fontSize: 11, color: "#f87171" }}>
          DELETE ACCOUNT (type DELETE to confirm)
        </div>
        <input
          value={confirmDelete}
          onChange={(e) => setConfirmDelete(e.target.value)}
          placeholder="Type DELETE"
          style={inputStyle}
        />
        <button
          type="button"
          onClick={requestDelete}
          style={{ ...btnStyle, borderColor: "#f87171", color: "#f87171" }}
        >
          Delete My Account
        </button>
      </div>
      {msg && <div style={{ fontSize: 11 }}>{msg}</div>}
    </div>
  );
}

function SettingsSideButton_impl({
  supabase,
  currentUserId,
}: {
  supabase: SupabaseLike;
  currentUserId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          ...btnStyle,
          position: "fixed",
          right: 12,
          bottom: 16,
          zIndex: 9998,
          background: "#111",
        }}
      >
        Settings
      </button>
      {open && (
        <div style={{ position: "fixed", right: 12, bottom: 56, zIndex: 9999 }}>
          <AccountSettingsPanel
            supabase={supabase}
            currentUserId={currentUserId}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </>
  );
}

// ============================================================================
// 9. LIGHTER AI MODERATION WRAPPER (Keeps your existing AI moderation intact)
// ============================================================================
function evaluateWithLighterModeration_impl(
  scores: Record<string, number>,
  overrides?: Partial<Record<string, number>>,
): { action: "allow" | "soft_warn" | "block"; reason?: string } {
  const hardLimits: Record<string, number> = {
    sexual_minors: 0.2,
    self_harm: 0.5,
    illegal_threats: 0.7,
  };
  for (const [k, max] of Object.entries(hardLimits)) {
    if ((scores[k] ?? 0) >= max) return { action: "block", reason: k };
  }
  const lighterLimits: Record<string, number> = {
    weapons: 0.92,
    violence: 0.9,
    harassment: 0.88,
    hate: 0.85,
    ...overrides,
  };
  for (const [k, max] of Object.entries(lighterLimits)) {
    const val = scores[k] ?? 0;
    if (val >= (max ?? 0.9)) return { action: "block", reason: k };
    if (val >= (max ?? 0.9) - 0.12) return { action: "soft_warn", reason: k };
  }
  return { action: "allow" };
}

// ============================================================================
// 10. OWNER & MODERATOR DELETE CONTROL (Server-Verified)
// ============================================================================
export type ModerationRequest = {
  action: "delete_post" | "delete_account" | "ban_account" | "unban_account";
  targetId: string;
  reason: string;
  confirm: string;
  confirmation: string;
};
export type ModerateCallback = (request: ModerationRequest) => Promise<unknown>;

async function performModeration(
  supabase: SupabaseLike,
  endpoint: string | undefined,
  moderate: ModerateCallback | undefined,
  request: ModerationRequest,
) {
  let result: any;
  if (moderate) result = await moderate(request);
  else {
    if (!endpoint)
      throw new Error("Connect this control to your existing moderation handler first.");
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const token = data?.session?.access_token;
    if (!token) throw new Error("Sign in required.");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
    });
    result = await response.json();
    if (!response.ok) throw new Error(result?.error || "Moderation request failed.");
  }
  if (
    !result ||
    result.error ||
    !(
      result.ok === true ||
      result.deleted === true ||
      result.banned === true ||
      result.unbanned === true
    )
  ) {
    throw new Error(result?.error || "The moderation handler did not confirm success.");
  }
  return result;
}

function ModerationDelete_impl({
  supabase,
  endpoint,
  moderate,
  targetKind,
  targetId,
  onDeleted,
}: {
  supabase: SupabaseLike;
  endpoint?: string;
  moderate?: ModerateCallback;
  targetKind: "post" | "account";
  targetId: string;
  onDeleted?: () => void;
}) {
  const [role, setRole] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    void cachedRole(supabase as any, "wc3_my_role").then((data) => {
      if (active) setRole(data);
    });
    return () => {
      active = false;
    };
  }, [supabase]);
  if (!["owner", "admin", "moderator"].includes(role ?? "")) return null;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    if (confirm !== "DELETE" || !reason.trim()) return setMsg('Enter a reason and type "DELETE".');
    pending.current = true;
    setBusy(true);
    setMsg("");
    try {
      await performModeration(supabase, endpoint, moderate, {
        action: targetKind === "post" ? "delete_post" : "delete_account",
        targetId,
        reason: reason.trim(),
        confirm: "DELETE",
        confirmation: "DELETE",
      });
      setOpen(false);
      onDeleted?.();
    } catch (error) {
      setMsg(kitError(error, "Moderation request failed."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <div style={{ display: "inline-block" }}>
      {targetKind === "account" && (
        <OwnerBanControl
          supabase={supabase}
          endpoint={endpoint}
          moderate={moderate}
          targetId={targetId}
        />
      )}
      <button type="button" disabled={busy} onClick={() => setOpen((v) => !v)} style={btnStyle}>
        Mod Delete {targetKind}
      </button>
      {open && (
        <form
          onSubmit={submit}
          style={{ ...boxStyle, marginTop: 6, display: "grid", gap: 6, maxWidth: 280 }}
        >
          <input
            aria-label="Deletion reason"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason..."
            style={inputStyle}
          />
          <input
            aria-label="Deletion confirmation"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Type DELETE"
            style={inputStyle}
          />
          <button type="submit" disabled={busy} style={primaryBtnStyle}>
            Confirm Delete
          </button>
          {msg && <div role="alert">{msg}</div>}
        </form>
      )}
    </div>
  );
}

// Staff suspension. The server, not this visibility check, grants access.
function OwnerBanControl_impl({
  supabase,
  endpoint,
  moderate,
  targetId,
  onBanned,
}: {
  supabase: SupabaseLike;
  endpoint?: string;
  moderate?: ModerateCallback;
  targetId: string;
  onBanned?: () => void;
}) {
  const [role, setRole] = useState<string | null>(null);
  const [action, setAction] = useState<"ban_account" | "unban_account" | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    void cachedRole(supabase as any, "wc3_my_role").then((data) => {
      if (active) setRole(data);
    });
    return () => {
      active = false;
    };
  }, [supabase]);
  if (!["owner", "admin", "moderator"].includes(role ?? "")) return null;
  const word = action === "unban_account" ? "UNBAN" : "BAN";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current || !action) return;
    if (confirm !== word || !reason.trim()) return setMessage(`Add a reason and type ${word}.`);
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      await performModeration(supabase, endpoint, moderate, {
        action,
        targetId,
        reason: reason.trim(),
        confirm: word,
        confirmation: word,
      });
      setMessage(action === "ban_account" ? "Account banned." : "Account unbanned.");
      setAction(null);
      setReason("");
      setConfirm("");
      onBanned?.();
    } catch (error) {
      setMessage(kitError(error, "Ban request failed. Try again."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <div style={{ display: "inline-grid", gap: 6 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setAction("ban_account");
            setConfirm("");
            setMessage("");
          }}
          style={btnStyle}
        >
          Ban account
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setAction("unban_account");
            setConfirm("");
            setMessage("");
          }}
          style={btnStyle}
        >
          Unban account
        </button>
      </div>
      {action && (
        <form onSubmit={submit} style={{ ...boxStyle, display: "grid", gap: 6, maxWidth: 280 }}>
          <input
            aria-label="Ban reason"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason"
            style={inputStyle}
          />
          <input
            aria-label="Ban confirmation"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={`Type ${word}`}
            style={inputStyle}
          />
          <button type="submit" disabled={busy} style={primaryBtnStyle}>
            {busy ? "Saving…" : `Confirm ${word.toLowerCase()}`}
          </button>
          <button type="button" disabled={busy} onClick={() => setAction(null)} style={btnStyle}>
            Cancel
          </button>
        </form>
      )}
      {message && <div role="status">{message}</div>}
    </div>
  );
}

/** IDs blocked in either direction; use to filter your own feed/profile views. */
export async function getBlockedUserIds(
  supabase: SupabaseLike,
  currentUserId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("wc3_blocks")
    .select("blocker_id, blocked_id")
    .or(`blocker_id.eq.${currentUserId},blocked_id.eq.${currentUserId}`);
  if (error) throw error;
  return [
    ...new Set<string>(
      (data ?? []).map((row: { blocker_id: string; blocked_id: string }) =>
        row.blocker_id === currentUserId ? row.blocked_id : row.blocker_id,
      ),
    ),
  ];
}

function BlockButton_impl({
  supabase,
  currentUserId,
  targetUserId,
  onChange,
}: {
  supabase: SupabaseLike;
  currentUserId: string | null;
  targetUserId: string;
  onChange?: (blocked: boolean) => void;
}) {
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    setReady(false);
    setError("");
    if (!currentUserId || currentUserId === targetUserId) return;
    supabase
      .from("wc3_blocks")
      .select("blocked_id")
      .eq("blocker_id", currentUserId)
      .eq("blocked_id", targetUserId)
      .maybeSingle()
      .then(({ data, error: err }: any) => {
        if (!active) return;
        if (err) setError(kitError(err, "Block status could not load."));
        else {
          setBlocked(Boolean(data));
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [supabase, currentUserId, targetUserId]);
  if (!currentUserId || currentUserId === targetUserId) return null;
  async function toggle() {
    if (!ready || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = blocked
        ? await supabase
            .from("wc3_blocks")
            .delete()
            .eq("blocker_id", currentUserId)
            .eq("blocked_id", targetUserId)
        : await supabase
            .from("wc3_blocks")
            .insert({ blocker_id: currentUserId, blocked_id: targetUserId });
      if (result.error) throw result.error;
      setBlocked(!blocked);
      onChange?.(!blocked);
    } catch (err) {
      setError(kitError(err, "Block could not be saved."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <div style={{ display: "inline-grid", gap: 4 }}>
      <button
        type="button"
        disabled={!ready || busy}
        onClick={() => void toggle()}
        style={btnStyle}
      >
        {busy ? "Saving…" : blocked ? "Unblock account" : "Block account"}
      </button>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}

/** Mount under the existing caption; does not replace your PostCard. */
function PostFeatures_impl({
  supabase,
  postId,
  currentUserId,
  authorId,
  people = [],
  moderationEndpoint,
  moderate,
}: {
  supabase: SupabaseLike;
  postId: string;
  currentUserId: string | null;
  authorId?: string;
  people?: PersonOption[];
  moderationEndpoint?: string;
  moderate?: ModerateCallback;
}) {
  const [blocked, setBlocked] = useState(false);
  async function reloadBlock() {
    if (!currentUserId || !authorId || authorId === currentUserId) return setBlocked(false);
    const { data } = await supabase.rpc("wc3_are_blocked", { p_a: currentUserId, p_b: authorId });
    setBlocked(Boolean(data));
  }
  useEffect(() => {
    void reloadBlock();
  }, [supabase, currentUserId, authorId]);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {!blocked && (
        <CommentsSection
          supabase={supabase}
          postId={postId}
          currentUserId={currentUserId}
          people={people}
        />
      )}
      {authorId && authorId !== currentUserId && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <BlockButton
            supabase={supabase}
            currentUserId={currentUserId}
            targetUserId={authorId}
            onChange={() => void reloadBlock()}
          />
          <OwnerBanControl
            supabase={supabase}
            endpoint={moderationEndpoint}
            moderate={moderate}
            targetId={authorId}
          />
        </div>
      )}
    </div>
  );
}

// Password recovery uses your EXISTING auth client and email service.
function ForgotPasswordPanel_impl({
  supabase,
  initialEmail = "",
}: {
  supabase: SupabaseLike;
  initialEmail?: string;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      // Never disclose whether the address has an account.
      setMessage("If that email has an account, a password-reset link will arrive shortly.");
    } catch (error) {
      setMessage(kitError(error, "Reset email could not be sent. Try again."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setOpen((value) => !value);
          setMessage("");
        }}
        style={{ ...btnStyle, border: 0, padding: "6px 0" }}
      >
        Forgot password?
      </button>
      {open && (
        <form onSubmit={submit} style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <label>
            Email
            <input
              aria-label="Recovery email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
            />
          </label>
          <button type="submit" disabled={busy} style={primaryBtnStyle}>
            {busy ? "Sending…" : "Email reset link"}
          </button>
        </form>
      )}
      {message && (
        <div role="status" style={{ marginTop: 8 }}>
          {message}
        </div>
      )}
    </div>
  );
}

function ResetPasswordForm_impl({ supabase }: { supabase: SupabaseLike }) {
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const recoveryLink = hash.get("type") === "recovery";
    const errors =
      hash.get("error_description") ||
      new URLSearchParams(window.location.search).get("error_description");
    if (errors) {
      setMessage("This reset link is invalid or expired. Request a new email.");
      setChecking(false);
    }
    const { data: listener } = supabase.auth.onAuthStateChange((event: string, session: any) => {
      if (active && event === "PASSWORD_RECOVERY" && session) {
        setReady(true);
        setChecking(false);
        setMessage("");
      }
    });
    // The existing auth client validates/exchanges the recovery link. Do not
    // manually exchange its PKCE code twice or overwrite the signed-in user.
    supabase.auth
      .getSession()
      .then(({ data, error }: any) => {
        if (!active) return;
        if (!error && recoveryLink && data?.session) setReady(true);
        setChecking(false);
      })
      .catch(() => {
        if (active) {
          setChecking(false);
          setMessage("This reset link could not be verified.");
        }
      });
    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [supabase]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || pending.current) return;
    if (password !== confirmation) return setMessage("The passwords do not match.");
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (await hasLeaked(password)) { setMessage(LEAKED); return; }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirmation("");
      setDone(true);
    } catch (error) {
      setMessage(kitError(error, "Password could not be changed. Try again."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (checking) return <p>Checking reset link…</p>;
  if (done) return <p role="status">Password changed. You can sign in with your new password.</p>;
  if (!ready)
    return (
      <div>
        <p role="status">
          {message || "Open the password-reset link from your email to continue."}
        </p>
        <ForgotPasswordPanel supabase={supabase} />
      </div>
    );
  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
      <label>
        New password
        <input
          aria-label="New password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
        />
      </label>
      <label>
        Confirm new password
        <input
          aria-label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          style={inputStyle}
        />
      </label>
      <button type="submit" disabled={busy} style={primaryBtnStyle}>
        {busy ? "Saving…" : "Change password"}
      </button>
      {message && <div role="alert">{message}</div>}
    </form>
  );
}

// ============================================================================
// 11. DROP-IN COMPATIBILITY LAYER
// Your app may already import these controls from an older file (for example
// `./social-kit`) and pass either `supabase` or the older `client` prop name.
// This layer accepts both spellings, ignores extra props your older code passes,
// and returns nothing instead of crashing your screen when no client is given.
// Your existing import lines and JSX keep working unchanged.
// ============================================================================
type LegacyProps = { supabase?: SupabaseLike; client?: SupabaseLike; [key: string]: any };

function withLegacy<P extends object>(
  Impl: React.ComponentType<P>,
  name: string,
): React.ComponentType<LegacyProps> {
  const Wrapped = function LegacyKitComponent(props: LegacyProps) {
    const { client, ...rest } = props;
    const supabase = rest.supabase ?? client;
    if (!supabase) {
      console.warn(
        `[wontchange-all-in-one] <${name}> needs your app's client: pass supabase={...} or client={...}`,
      );
      return null;
    }
    return <Impl {...({ ...rest, supabase } as unknown as P)} />;
  };
  Wrapped.displayName = name;
  return Wrapped;
}

export const FollowButton = withLegacy(FollowV6, "FollowButton");
export const FollowStats = withLegacy(StatsV6, "FollowStats");
export const CommentsSection = withLegacy(CommentsV6, "CommentsSection");
export const PinButton = withLegacy(PinV6, "PinButton");
export const ProfilePostsAndPinBoard = withLegacy(
  ProfilePostsAndPinBoard_impl,
  "ProfilePostsAndPinBoard",
);
export const LibraryAudio = withLegacy(AudioV6, "LibraryAudio");
export const ChatRoomPanel = withLegacy(ChatV6, "ChatRoomPanel");
export const ChatRoomButton = withLegacy(MessageV6, "ChatRoomButton");
export const MusicSelection = withLegacy(MusicV6, "MusicSelection");
export const OutfitRating = withLegacy(RatingV6, "OutfitRating");
export const ProfileRoleTags = withLegacy(ProfileRoleTags_impl, "ProfileRoleTags");
export const AccountSettingsPanel = withLegacy(AccountSettingsPanel_impl, "AccountSettingsPanel");
export const SettingsSideButton = withLegacy(SettingsSideButton_impl, "SettingsSideButton");
export const ModerationDelete = withLegacy(ModerationDelete_impl, "ModerationDelete");
export const OwnerBanControl = withLegacy(OwnerBanControl_impl, "OwnerBanControl");
export const PostFeatures = withLegacy(PostFeatures_impl, "PostFeatures");
export const PostComments = CommentsSection;
export const ModerationBan = OwnerBanControl;
export const BlockButton = withLegacy(BlockButton_impl, "BlockButton");
export const ForgotPasswordPanel = withLegacy(ForgotPasswordPanel_impl, "ForgotPasswordPanel");
export const ResetPasswordForm = withLegacy(ResetPasswordForm_impl, "ResetPasswordForm");

/** Older name for the lighter moderation wrapper; adds `allowed` alongside `action`. */
export function evaluateWithLighterModeration(
  scores: Record<string, number>,
  overrides?: Partial<Record<string, number>>,
): ModerationDecision {
  const decision = evaluateContextScores(scores);
  return { ...decision, allowed: decision.action !== "block" };
}

/** Older name for the small message button; opens the live chat rooms. */
export function MessageSpot({ client, supabase, currentUserId, people, Button }: LegacyProps) {
  return (
    <ChatRoomButton
      supabase={supabase ?? client}
      currentUserId={currentUserId}
      people={people ?? []}
    />
  );
}

/** Older name for the full messages view; renders the live chat rooms. */
export function MessagesPanel({
  client,
  supabase,
  currentUserId,
  people,
  onClose,
  Button,
}: LegacyProps) {
  return (
    <ChatRoomPanel
      supabase={supabase ?? client}
      currentUserId={currentUserId}
      people={people ?? []}
      onClose={onClose}
    />
  );
}

/** Older name for a one-to-one message view; opens the live chat rooms. */
export function DirectMessagesPanel({
  client,
  supabase,
  currentUserId,
  peerUserId,
  peerHandle,
  onClose,
}: LegacyProps) {
  return (
    <ChatRoomPanel
      supabase={supabase ?? client}
      currentUserId={currentUserId}
      people={peerUserId ? [{ id: peerUserId, label: peerHandle ?? peerUserId }] : []}
      onClose={onClose}
    />
  );
}

// ---------------------------------------------------------------------------
// Type names used by earlier versions of this kit, kept so existing imports
// of `Client`, `Person`, `Track`, and the rest still resolve.
// ---------------------------------------------------------------------------
export type Client = SupabaseLike;
export type Person = PersonOption;
export type Track = { id: string; title: string; artist: string; storage_path: string };
export type ButtonComponent = React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;

export interface MinimalSupabaseClient {
  from: (table: string) => any;
  auth?: any;
  storage?: any;
  rpc?: any;
  channel?: any;
  removeChannel?: any;
}

export interface CommentRow {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  author_handle?: string;
}

export interface PinnedPostItem {
  id: string;
  image_url: string;
  caption: string;
  author_handle?: string;
}

export interface ModerationScores {
  harassment?: number;
  hate?: number;
  violence?: number;
  weapons?: number;
  self_harm?: number;
  sexual_minors?: number;
  illegal_threats?: number;
}

export interface ModerationDecision {
  allowed: boolean;
  action: "allow" | "soft_warn" | "block";
  reason?: string;
}

export interface ProfileDetails {
  profession: string;
  business: string;
  interests: string[];
}
