import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { profileByIdQuery } from "@/lib/profiles";
import { fitGif } from "@/lib/gif-fit";
import { myPosts, saveProfile } from "@/lib/posts.functions";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";
import { PostCard } from "@/components/PostCard";
import { Button } from "@/components/ui/button";
import { BlurSettings } from "@/components/BlurCover";
import { AccountSettingsPanel } from "@/components/wontchange-addons-kit";
import { DeleteAccount } from "@/components/DeleteAccount";
import { SongClip } from "@/components/SongClip";
import { cutSong } from "@/lib/song-clip";
import { MusicSelection } from "@/components/social-kit";
import { profileExtrasQuery } from "@/lib/posts";
import { PhoneVerification, usePhoneRecoveryEnabled } from "@/components/wontchange-v64-phone";
import { NotificationSettings } from "@/components/NotificationSettings";
import { ProfileMusicLinkEditor } from "@/components/ProfileMusicLinkEditor";
import { OwnerSettings } from "@/components/OwnerSettings";
import { useLookOf } from "@/lib/owner";
import { BadgeChoice } from "@/components/BadgeChoice";
import { MyTag } from "@/components/Tags";
import { YourLook } from "@/components/YourLook";
import { ConnectionsEditor } from "@/components/Connections";
import { CameraSettings, VoiceSettings } from "@/components/DeviceSettings";
import { CustomSoundSettings } from "@/components/CustomSounds";
import { GlowSettings } from "@/components/GlowSettings";
import { CloseFriendsManager } from "@/components/CloseFriendsManager";
import { EyeOff, Crown, Sparkles, Bell, Bookmark, ChevronLeft, ChevronRight, Flame, LayoutGrid, Link2, Mic, Music, Palette, Search, ShieldCheck, Trophy, User } from "lucide-react";

export const Route = createFileRoute("/_authenticated/settings")({
  loader: ({ context }) => context.queryClient.ensureQueryData(profileByIdQuery(context.userId)),
  head: () => ({ meta: [{ title: "Your profile — WONTCHANGE" }, { name: "description", content: "Manage your WONTCHANGE pictures, colors and music." }, { property: "og:title", content: "Your profile — WONTCHANGE" }, { property: "og:description", content: "Manage your WONTCHANGE pictures, colors and music." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Settings,
});

const field = "w-full border border-border bg-card px-4 py-3 text-sm focus:outline-hidden";
const label = "block text-[11px] tracking-[0.2em] text-muted-foreground";

const PRESETS: { name: string; bg: string; fg: string; accent: string; card: string }[] = [
  { name: "Classic", bg: "#111111", fg: "#f5f5f5", accent: "#4da3ff", card: "#1c1c1c" },
  { name: "Paper", bg: "#f7f4ee", fg: "#1a1a1a", accent: "#e4572e", card: "#ffffff" },
  { name: "Bubblegum", bg: "#ffd6e8", fg: "#3b0a2a", accent: "#ff3c8e", card: "#fff0f6" },
  { name: "Ocean", bg: "#0b2545", fg: "#eef4ed", accent: "#5fd3f3", card: "#13315c" },
  { name: "Forest", bg: "#1b3022", fg: "#f1f7ed", accent: "#9be564", card: "#24412e" },
  { name: "Sunset", bg: "#2d1b3d", fg: "#fff3e6", accent: "#ff9f1c", card: "#3e2652" },
];

function ColorField({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className={label}>
      {name}
      <div className="mt-1 flex items-center gap-2 border border-border bg-card p-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${name} color picker`} className="size-10 shrink-0 cursor-pointer border-0 bg-transparent" />
        <input
          value={text}
          aria-label={`${name} hex code`}
          onChange={(e) => { setText(e.target.value); if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toLowerCase()); }}
          className="min-w-0 flex-1 bg-transparent font-mono text-sm uppercase text-foreground focus:outline-hidden"
        />
      </div>
    </label>
  );
}

function FilePick({ children, accept, onPick }: { children: ReactNode; accept: string; onPick: (f: File) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center rounded-full border border-border px-4 py-2 text-xs font-bold tracking-wider">
      {children}
      <input type="file" accept={accept} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
    </label>
  );
}

function usePicturePreview(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

type Section = "blur" | "owner" | "look" | "connections" | "voice" | "profile" | "appearance" | "posts" | "music" | "notifications" | "account";

function Settings() {
  const { userId } = Route.useRouteContext();
  const qc = useQueryClient();
  const { data: p } = useSuspenseQuery(profileByIdQuery(userId));
  const extras = useQuery({ ...profileExtrasQuery(p?.username ?? ""), enabled: !!p });
  const save = useServerFn(saveProfile);
  const loadMine = useServerFn(myPosts);
  const mine = useQuery({ queryKey: ["my-posts", userId], queryFn: () => loadMine() });
  const phoneRecoveryAvailable = usePhoneRecoveryEnabled();
  const [section, setSection] = useState<Section | null>(null);
  const runs = useLookOf(userId), isOwner = !!runs;
  const [query, setQuery] = useState("");

  const [f, setF] = useState({ username: "", display_name: "", bio: "", theme_bg: "#111111", theme_fg: "#f5f5f5", theme_accent: "#4da3ff", theme_card: "#1c1c1c", music_title: "" });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [bg, setBg] = useState<File | null>(null);
  const [clearBg, setClearBg] = useState(false);
  const [music, setMusic] = useState<File | null>(null);
  const [musicStart, setMusicStart] = useState(0);
  const [clearMusic, setClearMusic] = useState(false);
  const avatarPreview = usePicturePreview(avatar);
  const backgroundPreview = usePicturePreview(bg);
  const pictureUrl = (path: string) => /^https?:\/\//.test(path)
    ? path
    : supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const backgroundUrl = clearBg ? null : backgroundPreview ?? (
    p?.background_path ? extras.data?.background_url ?? pictureUrl(p.background_path) : null
  );

  useEffect(() => {
    if (p) setF({ username: p.username, display_name: p.display_name, bio: p.bio, theme_bg: p.theme_bg, theme_fg: p.theme_fg, theme_accent: p.theme_accent, theme_card: p.theme_card, music_title: p.music_title });
  }, [p]);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const submit = useMutation({
    mutationFn: async () => {
      const up = async (bucket: "avatars" | "media", file: File, tag: string) => {
        const path = `${userId}/${tag}-${crypto.randomUUID()}.${file.name.split(".").pop() ?? "bin"}`;
        const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type });
        if (error) throw new Error("Upload failed. Pictures must be under 5 MB, songs under 20 MB.");
        return path;
      };
      const avatarPath = avatar ? await up("avatars", await fitGif(avatar, "avatar"), "avatar") : undefined;
      const backgroundPath = bg ? await up("avatars", await fitGif(bg, "background"), "background") : clearBg ? null : undefined;
      const result = await save({
        data: {
          ...f,
          username: f.username.toLowerCase(),
          avatarPath,
          backgroundPath,
          ...(music ? { musicPath: await up("media", await cutSong(music, musicStart), "song") } : clearMusic ? { musicPath: null } : {}),
        },
      });
      return { result, avatarPath, backgroundPath };
    },
    onSuccess: ({ result, avatarPath, backgroundPath }) => {
      if (!result.ok) { toast.error(result.message, { duration: 8000 }); return; }
      // A picture waiting for a mod isn't on the profile yet, so don't show it as if it were.
      if (result.held.includes("avatar")) avatarPath = undefined;
      if (result.held.includes("background")) backgroundPath = undefined;
      const savedProfile = {
        ...p,
        ...f,
        username: f.username.toLowerCase(),
        ...(avatarPath ? { avatar_url: pictureUrl(avatarPath) } : {}),
        ...(backgroundPath !== undefined ? { background_path: backgroundPath } : {}),
      };
      if (backgroundPath !== undefined) {
        const key = profileExtrasQuery(savedProfile.username).queryKey;
        qc.setQueryData(key, (current: typeof extras.data) => current && {
          ...current,
          background_url: backgroundPath ? pictureUrl(backgroundPath) : null,
        });
      }
      // Unlock saving immediately; a slow background refresh must not block a second color change.
      qc.setQueryData(["profile-id", userId], savedProfile);
      qc.setQueryData(["profile", savedProfile.username], savedProfile);
      setF({ ...f, username: savedProfile.username });
      setAvatar(null); setBg(null); setMusic(null); setClearBg(false); setClearMusic(false);
      toast.success(result.message, { duration: result.held.length ? 8000 : 4000 });
      void qc.invalidateQueries({ queryKey: ["profile-id", userId] });
      void qc.invalidateQueries({ queryKey: ["profile", savedProfile.username] });
      void qc.invalidateQueries({ queryKey: profileExtrasQuery(savedProfile.username).queryKey });
      if (p?.username && p.username !== savedProfile.username) {
        void qc.invalidateQueries({ queryKey: ["profile", p.username] });
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save."),
  });

  if (!p) return <main className="p-10 text-sm text-muted-foreground">Your profile is still being set up. Refresh in a moment.</main>;

  const rows: { id: Section | "boards" | "challenges" | "fit"; group: string; label: string; hint: string; icon: ReactNode; to?: "/boards" | "/challenges" | "/fit" }[] = [
    ...(runs ? [{ id: "owner" as const, group: "Only you", label: runs.top ? "Owner settings" : "Co-owner settings", hint: "Your look, your lives and the whole app", icon: <Crown className="size-6" aria-hidden="true" /> }] : []),
    { id: "profile", group: "Your account", label: "Edit profile", hint: "Picture, name, bio and profile song", icon: <User className="size-6" aria-hidden="true" /> },
    { id: "appearance", group: "Your account", label: "Colors & background", hint: "Themes, colors and a background picture", icon: <Palette className="size-6" aria-hidden="true" /> },
    { id: "look", group: "Your account", label: "Your look", hint: "Name style, picture frame, chat bubbles and app color", icon: <Sparkles className="size-6" aria-hidden="true" /> },
    { id: "connections", group: "Your account", label: "Connections", hint: "Spotify, SoundCloud and Instagram on your profile", icon: <Link2 className="size-6" aria-hidden="true" /> },
    { id: "voice", group: "How you use WONTCHANGE", label: "Voice & video", hint: "Microphone, camera, push to talk and your sounds", icon: <Mic className="size-6" aria-hidden="true" /> },
    { id: "account", group: "Your account", label: "Account, messaging & support", hint: "Password, privacy, blocking, deleting", icon: <ShieldCheck className="size-6" aria-hidden="true" /> },
    { id: "boards", group: "How you use WONTCHANGE", label: "Saved boards", hint: "Posts you saved", icon: <Bookmark className="size-6" aria-hidden="true" />, to: "/boards" },
    { id: "posts", group: "How you use WONTCHANGE", label: "Your posts & stories", hint: "See and delete your posts", icon: <LayoutGrid className="size-6" aria-hidden="true" /> },
    { id: "blur", group: "How you use WONTCHANGE", label: "Sensitive photos", hint: "Turn the blur on or off", icon: <EyeOff className="size-6" aria-hidden="true" /> },
    { id: "notifications", group: "How you use WONTCHANGE", label: "Notifications", hint: "Push alerts for messages and new posts", icon: <Bell className="size-6" aria-hidden="true" /> },
    { id: "music", group: "How you use WONTCHANGE", label: "Shared music library", hint: "Add music everyone can use", icon: <Music className="size-6" aria-hidden="true" /> },
    { id: "challenges", group: "Explore", label: "Challenges", hint: "Today's and this week's prompts", icon: <Flame className="size-6" aria-hidden="true" />, to: "/challenges" },
    { id: "fit", group: "Explore", label: "Fit of the week", hint: "The leaderboard and your crowns", icon: <Trophy className="size-6" aria-hidden="true" />, to: "/fit" },
  ];
  const needle = query.trim().toLowerCase();
  const shown = rows.filter((r) => !needle || `${r.label} ${r.hint}`.toLowerCase().includes(needle));
  const groups = [...new Set(shown.map((r) => r.group))];
  const titles: Record<Section, string> = { blur: "Sensitive photos", owner: "Owner settings", look: "Your look", connections: "Connections", voice: "Voice & video", profile: "Edit profile", appearance: "Colors & background", posts: "Your posts & stories", music: "Shared music library", notifications: "Notifications", account: "Account, messaging & support" };
  const rowClass = "flex w-full items-center gap-4 px-1 py-4 text-left focus-visible:outline focus-visible:outline-2";
  const saveButton = (
    <Button disabled={submit.isPending} className="h-auto w-full rounded-full py-3 text-xs font-bold tracking-wider">
      {submit.isPending ? "SAFETY CHECK…" : "SAVE"}
    </Button>
  );

  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      {section === null ? (
        <>
          <h1 className="text-center font-display text-xl font-extrabold tracking-wide">Settings</h1>
          <div className="mt-5 flex items-center gap-4">
            <ProfileAvatar src={p.avatar_url} name={p.display_name || p.username} className="size-14" />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate font-bold">{p.display_name || p.username} {p.verified && <VerifiedBadge userId={p.id} className="size-4" />}</p>
              <Link to="/u/$username" params={{ username: p.username }} className="text-xs text-muted-foreground underline">View public profile</Link>
            </div>
          </div>
          {p.verified && <BadgeChoice userId={p.id} />}
          {p.verified && <MyTag userId={p.id} />}
          {p.suspended && <p className="mt-4 border border-destructive p-3 text-sm">Your account is paused while our safety team reviews it.</p>}
          <label className="mt-5 flex items-center gap-3 rounded-full bg-muted px-4 py-3">
            <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search settings" aria-label="Search settings" className="w-full bg-transparent text-base focus:outline-hidden" />
          </label>
          {shown.length === 0 && <p className="mt-8 text-sm text-muted-foreground">No settings match that.</p>}
          {groups.map((group) => (
            <section key={group} aria-label={group} className="mt-6 border-t border-border pt-4">
              <h2 className="text-sm font-semibold text-muted-foreground">{group}</h2>
              <ul>
                {shown.filter((r) => r.group === group).map((r) => (
                  <li key={r.id}>
                    {r.to ? (
                      <Link to={r.to} className={rowClass}>
                        {r.icon}
                        <span className="min-w-0 flex-1"><span className="block text-base">{r.label}</span><span className="block truncate text-xs text-muted-foreground">{r.hint}</span></span>
                        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </Link>
                    ) : (
                      <button type="button" onClick={() => setSection(r.id as Section)} className={rowClass}>
                        {r.icon}
                        <span className="min-w-0 flex-1"><span className="block text-base">{r.label}</span><span className="block truncate text-xs text-muted-foreground">{r.hint}</span></span>
                        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Back to settings" onClick={() => setSection(null)} className="grid size-10 place-items-center rounded-full border border-border focus-visible:outline focus-visible:outline-2">
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <h1 className="font-display text-xl font-extrabold tracking-wide">{titles[section]}</h1>
          </div>
          <div className="mt-6">
            {(section === "profile" || section === "appearance") && (
              <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
                <fieldset disabled={submit.isPending} className="contents">
                {section === "profile" && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <ProfileAvatar src={avatarPreview ?? p.avatar_url} name={f.display_name || f.username} className="size-20" />
            <FilePick accept="image/*" onPick={setAvatar}>{avatar ? "PICTURE READY" : "CHANGE PICTURE"}</FilePick>
          </div>
          <label className={label}>USERNAME<input value={f.username} onChange={(e) => set("username")(e.target.value)} className={`${field} mt-1`} /></label>
          <label className={label}>DISPLAY NAME<input value={f.display_name} maxLength={50} onChange={(e) => set("display_name")(e.target.value)} className={`${field} mt-1`} /></label>
          <label className={label}>BIO<textarea value={f.bio} maxLength={280} rows={4} onChange={(e) => set("bio")(e.target.value)} className={`${field} mt-1`} /></label>

          <h2 className="pt-4 font-display text-lg font-bold tracking-wider">PROFILE SONG</h2>
          <div className="flex flex-wrap items-center gap-2">
            <FilePick accept="audio/*" onPick={(file) => { setMusic(file); setMusicStart(0); setClearMusic(false); }}>{music ? music.name.slice(0, 24) : "UPLOAD SONG"}</FilePick>
            {(p.music_path || music) && <button type="button" onClick={() => { setMusic(null); setClearMusic(true); }} className="text-xs underline">REMOVE SONG</button>}
            {p.music_status === "pending" && <span className="text-[11px] text-muted-foreground">Waiting for a moderator</span>}
          </div>
          {music && <SongClip file={music} start={musicStart} onStart={setMusicStart} />}
          <label className={label}>SONG NAME<input value={f.music_title} maxLength={100} onChange={(e) => set("music_title")(e.target.value)} className={`${field} mt-1`} /></label>
          <ProfileMusicLinkEditor username={p.username} />
        </div>

                )}
                {section === "appearance" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((t) => (
              <button type="button" key={t.name} onClick={() => setF((s) => ({ ...s, theme_bg: t.bg, theme_fg: t.fg, theme_accent: t.accent, theme_card: t.card }))}
                className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[11px]">
                <span className="size-3 rounded-full" style={{ background: t.bg, boxShadow: `inset 0 0 0 3px ${t.accent}` }} /> {t.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <ColorField name="BACKGROUND" value={f.theme_bg} onChange={set("theme_bg")} />
            <ColorField name="TEXT" value={f.theme_fg} onChange={set("theme_fg")} />
            <ColorField name="ACCENT" value={f.theme_accent} onChange={set("theme_accent")} />
            <ColorField name="CARDS" value={f.theme_card} onChange={set("theme_card")} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilePick accept="image/*" onPick={(file) => { setBg(file); setClearBg(false); }}>{bg ? "BACKGROUND READY" : "BACKGROUND PICTURE"}</FilePick>
            {(p.background_path || bg) && <button type="button" onClick={() => { setBg(null); setClearBg(true); }} className="text-xs underline">REMOVE BACKGROUND</button>}
          </div>
          <div aria-label="Preview" className="border border-border p-5" style={{ background: backgroundUrl ? `linear-gradient(${f.theme_bg}99, ${f.theme_bg}), url("${backgroundUrl}") center/cover` : f.theme_bg, color: f.theme_fg }}>
            <p className="font-display text-2xl font-extrabold">{f.display_name || f.username}</p>
            <p className="text-xs opacity-70">@{f.username}</p>
            <div className="mt-3 p-3 text-sm" style={{ background: f.theme_card }}>A post on your profile <span style={{ color: f.theme_accent }}>#wontchange</span></div>
          </div>
        </div>

                )}
                {saveButton}
                </fieldset>
              </form>
            )}
            {section === "posts" && (
              <>
      <CloseFriendsManager userId={userId} />
      <h2 className="mt-8 font-display text-lg font-bold tracking-wider">YOUR POSTS</h2>
      <p className="mt-1 text-xs text-muted-foreground">Tap the trash icon to delete one.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(mine.data ?? []).map((post) => <PostCard key={post.id} post={post} />)}
      </div>
      {mine.data?.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Nothing yet — share your first post from the feed.</p>}

              </>
            )}
            {section === "music" && (
              <>
      <p className="mt-1 text-xs text-muted-foreground">Upload music you have the rights to share. It becomes available to everyone to add to their posts.</p>
      <div className="mt-6">
        <MusicSelection client={supabase} currentUserId={userId} />
      </div>

              </>
            )}
            {section === "owner" && isOwner && <OwnerSettings userId={userId} />}
            {section === "look" && <YourLook userId={userId} username={p.display_name || p.username} avatar={p.avatar_url} />}
            {section === "connections" && <ConnectionsEditor userId={userId} />}
            {section === "voice" && <><VoiceSettings /><GlowSettings /><CameraSettings /><CustomSoundSettings /></>}
            {section === "blur" && <BlurSettings userId={userId} />}
            {section === "notifications" && <NotificationSettings userId={userId} />}
            {section === "account" && (
              <>
      <div className="mt-6">
        <AccountSettingsPanel supabase={supabase} currentUserId={userId} />
      </div>
      {phoneRecoveryAvailable && <PhoneVerification client={supabase} Button={Button} />}
      <div className="mt-10 max-w-md border-t border-border pt-6"><DeleteAccount /></div>
              </>
            )}
          </div>
        </>
      )}
    </main>
  );
}
