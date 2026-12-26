import { ReportForm } from "@/components/ReportForm";
import { useUnblocked } from "@/lib/blocks";
import { ModCrown } from "@/components/StaffPicks";
import { BroughtBadges, CircleButton } from "@/components/Circle";
import { createFileRoute, notFound, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Fragment, type CSSProperties, useCallback, useEffect, useState } from "react";
import { FollowButton, FollowStats } from "@/components/wontchange-v6-social";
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
import { VerifiedBadge } from "@/components/ProfileBits";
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
import { ProfileActions, ProfilePicture, ProfilePosts, ProfileTabs, type PostsView, type ProfileTab } from "@/components/ProfileParts";
import { Entrance } from "@/components/Entrance";
import { OwnerName } from "@/components/OwnerName";
import { PLAIN, useLookPick } from "@/lib/looks";
import { BoardShelf } from "@/components/BoardShelf";
import { useAnyLook } from "@/lib/tags";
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
  const [tab, setTab] = useState<ProfileTab>("posts");
  const [view, setView] = useState<PostsView>("full");
  const { user } = useUser();
  // Whose entrance already played, so changing tabs doesn't play it again.
  const [greeted, setGreeted] = useState<string | null>(null);
  // An old look being shown in place of the current one.
  const [era, setEra] = useState<Era | null>(null);
  const { data: p } = useSuspenseQuery(profileQuery(u));
  const pick = useLookPick(p?.id), first = pick?.tab === "guestbook" && !user ? "posts" : pick?.tab ?? "posts";
  useEffect(() => { setTab(first); setEra(null); }, [u, first]);
  const look = useAnyLook()(p?.id);
  const { blocked, keep } = useUnblocked();
  const { data: allPosts = [], isPending: postsPending } = useQuery(feedQuery({ username: u }));
  const { data: allStories = [] } = useQuery(storiesQuery(u));
  const posts = keep(allPosts, (post) => post.author.id), stories = keep(allStories, (post) => post.author.id);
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
  const [reporting, setReporting] = useState(false);
  const send = useMutation({
    mutationFn: (reason: string) => report({ data: { profileId: p?.id ?? "", reason } }),
    onSuccess: () => { setReporting(false); toast.success("Thanks. A moderator will review this profile."); },
    onError: () => { toast.error("Couldn't send the report. Try again."); },
  });
  if (!p) return null;
  const accountGuards =
    user && user.id !== p.id ? (
      <div className="flex flex-wrap items-start gap-3">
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
      {look?.profile && greeted !== p.id && <div className="pointer-events-none fixed inset-0 z-50"><Entrance name={look.called ?? name} colors={look.colors} onDone={() => setGreeted(p.id)} /></div>}
      {era && <EraBanner key={era.id} era={era} userId={p.id} own={ownProfile} onClose={() => setEra(null)} />}
      <main className="mx-auto max-w-5xl px-4 pb-14 pt-8 sm:px-12 sm:pt-14">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:gap-8">
          <ProfilePicture key={avatarUrl ?? ""} src={avatarUrl} name={name} stories={era ? [] : stories} currentUserId={user?.id} />
          <div className="w-full min-w-0 sm:flex-1">
            <h1 className="flex items-center gap-2 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
              <OwnerName userId={p.id}>{name}</OwnerName>
              {p.verified && <VerifiedBadge userId={p.id} initialUrl={verificationLogo ?? undefined} className="size-7 drop-shadow-[0_0_1.5px_rgb(0_0_0/0.6)] sm:size-8" />}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">@{p.username}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden"><StaffTag userId={p.id} />{user && <ModCrown userId={p.id} />}<MindsChangedBadge userId={p.id} /><DuoBadge userId={p.id} />{user && <BroughtBadges userId={user.id} other={p.id} />}</div>
            {p.bio && <p className="mt-4 max-w-2xl whitespace-pre-wrap break-words text-base">{p.bio}</p>}
            {!era && <ProfileStatus userId={p.id} />}
            <div className="wc-profile-stats mt-5"><FollowStats client={supabase} profileUserId={p.id} /></div>
            <ProfileActions
              username={p.username}
              name={name}
              main={user && !ownProfile ? <>
                <FollowButton client={supabase} currentUserId={user.id} targetUserId={p.id} />
                <CircleButton key={p.id} userId={user.id} other={p.id} username={p.username} />
                <MessageSpot
                  client={supabase}
                  currentUserId={user.id}
                  people={(members ?? []).map((m) => ({ id: m.id, label: "@" + m.username }))}
                  initialRecipientId={p.id}
                  label="Message"
                />
              </> : null}
              moreLabel={ownProfile ? "Edit" : "More"}
              more={ownProfile ? (era ? null : <div className="-mt-2 flex flex-wrap items-start gap-x-2">
                <Link to="/settings" className="mt-2 inline-block rounded-full border border-border px-3 py-1 text-xs font-medium">All settings</Link>
                <ProfileStyleEditor userId={p.id} />
                <ProfileCard userId={p.id} username={p.username} name={name} avatar={p.avatar_url} background={extras?.background_url ?? null} bg={picked.bg} fg={picked.fg} accent={style?.accent ?? profileAppearance?.accent ?? p.theme_accent} />
                <StartDuo userId={p.id} />
                <StaffTagColorPicker userId={p.id} />
              </div>) : user ? <>
                {accountGuards}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    aria-expanded={reporting}
                    onClick={() => setReporting((v) => !v)}
                    className="min-h-9 rounded-full border border-border px-4 text-xs font-bold"
                  >
                    Report profile
                  </button>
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
                {reporting && <ReportForm busy={send.isPending} onSend={(reason) => send.mutate(reason)} onCancel={() => setReporting(false)} />}
              </> : null}
            />
            {ownProfile && !era && <DuoRequests userId={p.id} />}
            {song.url && <SongPill url={song.url} title={song.title} art={avatarUrl} />}
            {song.link && <LinkedSongPill link={song.link} art={avatarUrl} />}
            {!era && user && <ConnectionsRow ownerId={p.id} userId={user.id} />}
            <FitCrownRow userId={p.id} />
            <ProfileRoleTags supabase={supabase} userId={p.id} isOwnProfile={ownProfile} />
          </div>
        </div>
        {(pick?.rows ?? PLAIN.rows).map((row) => (
          <Fragment key={row}>
            {row === "pin" ? <WontChangePin key={p.id} userId={p.id} own={ownProfile} />
              : row === "highlights" ? <HighlightsRow username={p.username} ownerId={p.id} currentUserId={user?.id} />
                : <ErasRow key={`eras-${p.id}`} userId={p.id} own={ownProfile} viewing={era?.id ?? null} onView={(next) => { setEra(next); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
          </Fragment>
        ))}
        <ProfileTabs tab={tab} onTab={setTab} posts={posts.length} guestbook={!!user} view={view} onView={setView} />
        {tab === "pins" ? (
          <ProfilePinBoard profileUserId={p.id} currentUserId={user?.id ?? null} showProfileBackdrop={!!backgroundUrl} />
        ) : tab === "boards" ? (
          <BoardShelf owner={p.id} viewer={user?.id ?? null} empty={ownProfile ? "No boards yet. Tap the bookmark on any post to start one." : "No boards yet."} />
        ) : tab === "guestbook" && user ? (
          <GuestbookSection key={`guests-${p.id}`} ownerId={p.id} userId={user.id} tab />
        ) : (
          <>
            <ProfilePosts posts={posts} view={view} list={(era?.layout ?? style?.layout) === "list"} backdrop={!!backgroundUrl} theme={theme} />
            {postsPending && <p className="mt-4 text-sm text-muted-foreground">Loading posts…</p>}
            {!postsPending && posts.length === 0 && (
              <p className="mt-6 text-sm text-muted-foreground">{blocked.has(p.id) ? "You can't see each other's posts because one of you blocked the other." : "No posts yet."}</p>
            )}
          </>
        )}
        <p className="mt-12 text-xs text-muted-foreground">
          Member since {new Date(p.created_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
        </p>
      </main>
    </div>
  );
}

    
