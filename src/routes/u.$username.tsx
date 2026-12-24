import { createFileRoute, notFound, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import { FollowButton, FollowStats, Surface } from "@/components/wontchange-v6-social";
import { Button } from "@/components/ui/button";
import { ProfilePinBoard } from "@/components/wontchange-v6-profile";
import { supabase } from "@/integrations/supabase/client";
import { ProfileRoleTags } from "@/components/wontchange-addons-kit";
import { MessageSpot, ModerationDelete } from "@/components/social-kit";
import {
  BlockButton,
  ModerationBan,
  type ModerateCallback,
} from "@/components/wontchange-all-in-one";
import { wc3Moderate } from "@/lib/moderation-kit.functions";
import { profileQuery, membersQuery } from "@/lib/profiles";
import { feedQuery, profileExtrasQuery, storiesQuery } from "@/lib/posts";
import { getProfileVerificationLogo, reportContent } from "@/lib/posts.functions";
import { useUser } from "@/lib/session";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";
import { readableColors, usePictureColor } from "@/lib/readable-colors";
import { GuestbookSection } from "@/components/Together";
import { EraBanner, ErasRow } from "@/components/Eras";
import { DuoBadge, DuoRequests, StartDuo } from "@/components/Duos";
import { ProfileCard } from "@/components/ProfileCard";
import type { Era } from "@/lib/eras.functions";
import { ConnectionsRow } from "@/components/Connections";
import { FitCrownRow } from "@/components/FitCrown";
import { LinkedSongPill, SongPill } from "@/components/SongPill";
import { MindsChangedBadge, WontChangePin } from "@/components/ProfileMinds";
import { ProfileStatus, ProfileStyleEditor, useProfileStyle } from "@/components/ProfileStyle";
import { readableOn, StaffTag, StaffTagColorPicker } from "@/components/StaffRoleBadge";
import { PostCard } from "@/components/PostCard";
import { Entrance } from "@/components/Entrance";
import { OwnerName } from "@/components/OwnerName";
import { useOwnerLook } from "@/lib/owner";
import { StoriesBar } from "@/components/StoriesBar";
import { HighlightsRow } from "@/components/Highlights";
export const Route = createFileRoute("/u/$username")({
  loader: async ({ context, params }) => {
    const u = params.username.toLowerCase();
    const p = await context.queryClient.ensureQueryData(profileQuery(u));
    if (!p) throw notFound();
    const verificationLogo = p.verified && !p.suspended
      ? await getProfileVerificationLogo({ data: { userId: p.id } }).catch(() => null)
      : null;
    return { name: p.display_name || p.username, bio: p.bio, verificationLogo };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData
      ? `${loaderData.name} (@${params.username}) — WONTCHANGE`
      : "Profile — WONTCHANGE";
    const desc = loaderData?.bio || "A member of WONTCHANGE.";
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "profile" },
        { name: "twitter:card", content: "summary" },
        ...(loaderData ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  component: ProfilePage,
  notFoundComponent: () => (
    <main className="mx-auto max-w-6xl px-5 py-20 text-center sm:px-12">
      <h1 className="font-display text-4xl font-extrabold">NO ONE HERE.</h1>
      <Link to="/people" className="mt-6 inline-block text-xs tracking-wider underline">
        SEE ALL MEMBERS
      </Link>
    </main>
  ),
  errorComponent: ({ error }: ErrorComponentProps) => (
    <main className="mx-auto max-w-6xl px-5 py-20 text-center text-sm text-muted-foreground">
      {error instanceof Error ? error.message : "Something went wrong."}
    </main>
  ),
});
function ProfilePage() {
  const { username } = Route.useParams();
  const { verificationLogo } = Route.useLoaderData();
  const u = username.toLowerCase();
  const [tab, setTab] = useState<"posts" | "pins">("posts");
  const { user } = useUser();
  const look = useOwnerLook();
  // Whose entrance already played, so changing tabs doesn't play it again.
  const [greeted, setGreeted] = useState<string | null>(null);
  // An old look being shown in place of the current one.
  const [era, setEra] = useState<Era | null>(null);
  useEffect(() => { setTab("posts"); setEra(null); }, [u]);
  const { data: p } = useSuspenseQuery(profileQuery(u));
  const { data: posts = [], isPending: postsPending } = useQuery(feedQuery({ username: u }));
  const { data: stories = [] } = useQuery(storiesQuery(u));
  const { data: extras } = useQuery(profileExtrasQuery(u));
  const backgroundUrl = era ? era.background_url : extras?.background_url;
  const style = useProfileStyle(p?.id ?? "").data;
  const pictureColor = usePictureColor(backgroundUrl);
  const [wideBackgroundUrl, setWideBackgroundUrl] = useState<string | null>(null);
  const measureBackground = useCallback((image: HTMLImageElement | null) => {
    if (!image?.naturalHeight || !backgroundUrl) return;
    setWideBackgroundUrl(image.naturalWidth > image.naturalHeight ? backgroundUrl : null);
  }, [backgroundUrl]);

  const { data: members } = useQuery(membersQuery());
  const moderate = useServerFn(wc3Moderate);
  const moderateAction: ModerateCallback = (payload) => moderate({ data: payload });
  const report = useServerFn(reportContent);
  const send = useMutation({
    mutationFn: (reason: string) => report({ data: { profileId: p?.id ?? "", reason } }),
    onSuccess: () => toast.success("Thanks. A moderator will review this profile."),
  });
  if (!p) return null;
  const accountGuards =
    user && user.id !== p.id ? (
      <div className="mt-4 flex flex-wrap items-start gap-3">
        <BlockButton client={supabase} currentUserId={user.id} targetUserId={p.id} />
        <ModerationBan client={supabase} targetId={p.id} moderate={moderateAction} />
      </div>
    ) : null;
  const name = p.display_name || p.username;
  // The profile owner's saved admin scheme is public on their profile.
  // Keep the background GIF visible beneath a translucent color wash for every visitor.
  const profileAppearance = extras?.appearance;
  const ownProfile = user?.id === p.id;
  const profileColor = (variable: string, fallback: string) =>
    ownProfile && !era ? `var(${variable}, ${fallback})` : fallback;
  const picked = {
    bg: era?.bg ?? profileAppearance?.background ?? p.theme_bg,
    fg: era?.fg ?? profileAppearance?.foreground ?? p.theme_fg,
    card: era?.card ?? profileAppearance?.card ?? p.theme_card,
  };
  // Colours that can't be read are swapped for ones that can, so they no longer follow the picked scheme.
  const readable = readableColors(picked, pictureColor);
  const readableColor = (key: "bg" | "fg" | "card", variable: string) =>
    readable[key] === picked[key] ? profileColor(variable, picked[key]) : readable[key];
  const bg = readableColor("bg", "--wc-bg");
  const fg = readableColor("fg", "--wc-text");
  const accent = profileColor("--wc-accent", era?.accent ?? profileAppearance?.accent ?? p.theme_accent);
  const card = readableColor("card", "--wc-surface");
  const styleAccent = era ? era.style_accent : style?.accent;
  const avatarUrl = era ? era.avatar_url : p.avatar_url;
  const song = era ? { url: era.music_url, title: era.music_title, link: era.music_link } : { url: extras?.music_url, title: extras?.music_title ?? "", link: extras?.music_link };
  const theme = {
    "--background": bg,
    "--foreground": fg,
    "--card": card,
    "--card-foreground": fg,
    "--verified": accent,
    "--primary": accent,
    "--primary-foreground": bg,
    "--muted-foreground": `color-mix(in oklab, ${fg} 65%, transparent)`,
    "--border": `color-mix(in oklab, ${fg} 18%, transparent)`,
        backgroundColor: bg,
    ...(styleAccent ? { "--primary": styleAccent, "--primary-foreground": readableOn(styleAccent) } : {}),
  } as CSSProperties;
  if (p.suspended || extras?.suspended)
    return (
      <main className="mx-auto max-w-3xl px-5 py-20 text-center text-sm text-muted-foreground">
        This profile is paused while our safety team reviews it.{accountGuards}
      </main>
    );
  return (
        <div style={theme} className="relative isolate min-h-screen bg-background text-foreground">
      {backgroundUrl && (
        <div aria-hidden="true" className="pointer-events-none sticky top-0 -z-10 -mb-[100dvh] h-dvh overflow-hidden sm:fixed sm:inset-0 sm:mb-0 sm:h-auto">
          {/* Fill the space around the fitted GIF with a soft copy of the same animation. */}
          <img
            src={backgroundUrl}
            alt=""
            className="absolute inset-0 h-full w-full scale-110 object-cover object-center opacity-30 blur-2xl sm:opacity-100"
          />
          <img
            ref={measureBackground}
            onLoad={(event) => measureBackground(event.currentTarget)}
            src={backgroundUrl}
            alt=""
            className={`absolute inset-0 h-full w-full sm:object-scale-down sm:object-center ${
              wideBackgroundUrl === backgroundUrl ? "object-cover object-center" : "object-contain object-top"
            }`}
          />
          <div className="absolute inset-0 bg-background opacity-25 sm:opacity-[0.48]" />
        </div>
      )}
      {look?.profile && look.id === p.id && greeted !== p.id && <div className="pointer-events-none fixed inset-0 z-50"><Entrance name={name} colors={look.colors} onDone={() => setGreeted(p.id)} /></div>}
      {era && <EraBanner key={era.id} era={era} userId={p.id} own={ownProfile} onClose={() => setEra(null)} />}
      <main className="mx-auto max-w-5xl px-5 py-14 sm:px-12">
        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
          <ProfileAvatar src={avatarUrl} name={name} className="size-28 text-3xl" blendWithBackdrop={!!backgroundUrl} />
          <div className="min-w-0 max-w-full sm:flex-1">
            <h1 className="flex items-center gap-2 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
              <OwnerName userId={p.id}>{name}</OwnerName>
              {p.verified && <VerifiedBadge userId={p.id} initialUrl={verificationLogo ?? undefined} className="size-7 sm:size-8" />}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">@{p.username}</p>
            {p.verified && (
              <p className="mt-2 text-[11px] tracking-[0.2em] text-verified">VERIFIED MEMBER</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2"><StaffTag userId={p.id} /><MindsChangedBadge userId={p.id} /><DuoBadge userId={p.id} /></div>
            {user?.id === p.id && <StaffTagColorPicker userId={p.id} />}
            {song.url && <SongPill url={song.url} title={song.title} art={avatarUrl} />}
            {song.link && <LinkedSongPill link={song.link} art={avatarUrl} />}
            {!era && user && <ConnectionsRow ownerId={p.id} userId={user.id} />}
            {!era && <ProfileStatus userId={p.id} />}
            {ownProfile && !era && <ProfileStyleEditor userId={p.id} />}
            {ownProfile && !era && <ProfileCard userId={p.id} username={p.username} name={name} avatar={p.avatar_url} background={extras?.background_url ?? null} bg={picked.bg} fg={picked.fg} accent={style?.accent ?? profileAppearance?.accent ?? p.theme_accent} />}
            {ownProfile && !era && <StartDuo userId={p.id} />}
            {ownProfile && !era && <DuoRequests userId={p.id} />}
            <FitCrownRow userId={p.id} />
            <ProfileRoleTags supabase={supabase} userId={p.id} isOwnProfile={user?.id === p.id} />
            <div className="mt-4 flex flex-wrap gap-4">
              <FollowStats client={supabase} profileUserId={p.id} />
              <FollowButton
                client={supabase}
                currentUserId={user?.id ?? null}
                targetUserId={p.id}
              />
            </div>
            {accountGuards}
          </div>
        </div>
        {p.bio && <p className="mt-8 max-w-2xl whitespace-pre-wrap text-base">{p.bio}</p>}
        <WontChangePin key={p.id} userId={p.id} own={user?.id === p.id} />
        <ErasRow key={`eras-${p.id}`} userId={p.id} own={ownProfile} viewing={era?.id ?? null} onView={(next) => { setEra(next); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
        {user && <GuestbookSection key={`guests-${p.id}`} ownerId={p.id} userId={user.id} />}
        <StoriesBar stories={stories} currentUserId={user?.id} />
        <HighlightsRow username={p.username} ownerId={p.id} currentUserId={user?.id} />
        <Surface>
          <div role="tablist" className="wc6-tabs">
            <Button variant="ghost" role="tab" aria-selected={tab === "posts"} onClick={() => setTab("posts")}>
              Posts · {posts.length}
            </Button>
            <Button variant="ghost" role="tab" aria-selected={tab === "pins"} onClick={() => setTab("pins")}>
              Pinned posts
            </Button>
          </div>
        </Surface>
        {tab === "pins" ? (
          <ProfilePinBoard profileUserId={p.id} currentUserId={user?.id ?? null} showProfileBackdrop={!!backgroundUrl} />
        ) : (
          <>
            <div className={`mt-6 grid gap-4 ${(era?.layout ?? style?.layout) === "list" ? "mx-auto max-w-xl" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
              {posts.map((post, i) => (
                <PostCard key={post.id} post={post} eager={i < 3} showProfileBackdrop={!!backgroundUrl} />
              ))}
            </div>
            {postsPending && <p className="mt-4 text-sm text-muted-foreground">Loading posts…</p>}
            {!postsPending && posts.length === 0 && (
              <p className="mt-4 text-sm text-muted-foreground">No posts yet.</p>
            )}
          </>
        )}
        {user && user.id !== p.id && (
          <div className="mt-12 flex flex-wrap items-center gap-3">
            <MessageSpot
              client={supabase}
              currentUserId={user.id}
              people={(members ?? []).map((m) => ({ id: m.id, label: "@" + m.username }))}
              initialRecipientId={p.id}
            />
            <ModerationDelete
              client={supabase}
              moderate={(payload) => moderate({ data: payload })}
              targetId={p.id}
              targetKind="account"
              onDeleted={() => {
                window.location.href = "/people";
              }}
            />
          </div>
        )}
        <div className="mt-12 flex items-center justify-between text-[11px] tracking-[0.2em] text-muted-foreground">
          <span>
            MEMBER SINCE{" "}
            {new Date(p.created_at)
              .toLocaleDateString("en-US", { month: "short", year: "numeric" })
              .toUpperCase()}
          </span>
          {user && user.id !== p.id && (
            <Button variant="ghost"
              onClick={() => {
                const r = prompt("Why are you reporting this profile?");
                if (r?.trim()) send.mutate(r.trim());
              }}
              className="underline"
            >
              REPORT PROFILE
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}

    
