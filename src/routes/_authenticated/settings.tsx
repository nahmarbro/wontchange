import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { profileByIdQuery } from "@/lib/profiles";
import { myPosts, saveProfile } from "@/lib/posts.functions";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";
import { PostCard } from "@/components/PostCard";
import { Button } from "@/components/ui/button";
import { AccountSettingsPanel } from "@/components/wontchange-addons-kit";
import { MusicSelection } from "@/components/social-kit";
import { profileExtrasQuery } from "@/lib/posts";
import { PhoneVerification, usePhoneRecoveryEnabled } from "@/components/wontchange-v64-phone";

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

function Settings() {
  const { userId } = Route.useRouteContext();
  const qc = useQueryClient();
  const { data: p } = useSuspenseQuery(profileByIdQuery(userId));
  const extras = useQuery({ ...profileExtrasQuery(p?.username ?? ""), enabled: !!p });
  const save = useServerFn(saveProfile);
  const loadMine = useServerFn(myPosts);
  const mine = useQuery({ queryKey: ["my-posts", userId], queryFn: () => loadMine() });
  const phoneRecoveryAvailable = usePhoneRecoveryEnabled();

  const [f, setF] = useState({ username: "", display_name: "", bio: "", theme_bg: "#111111", theme_fg: "#f5f5f5", theme_accent: "#4da3ff", theme_card: "#1c1c1c", music_title: "" });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [bg, setBg] = useState<File | null>(null);
  const [clearBg, setClearBg] = useState(false);
  const [music, setMusic] = useState<File | null>(null);
  const [clearMusic, setClearMusic] = useState(false);
  const avatarPreview = usePicturePreview(avatar);
  const backgroundPreview = usePicturePreview(bg);
  const backgroundUrl = clearBg ? null : backgroundPreview ?? extras.data?.background_url;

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
      return save({
        data: {
          ...f,
          username: f.username.toLowerCase(),
          ...(avatar ? { avatarPath: await up("avatars", avatar, "avatar") } : {}),
          ...(bg ? { backgroundPath: await up("avatars", bg, "background") } : clearBg ? { backgroundPath: null } : {}),
          ...(music ? { musicPath: await up("media", music, "song") } : clearMusic ? { musicPath: null } : {}),
        },
      });
    },
    onSuccess: (r) => {
      if (!r.ok) { toast.error(r.message, { duration: 8000 }); return; }
      const savedProfile = { ...p, ...f, username: f.username.toLowerCase() };
      // Unlock saving immediately; a slow background refresh must not block a second color change.
      qc.setQueryData(["profile-id", userId], savedProfile);
      qc.setQueryData(["profile", savedProfile.username], savedProfile);
      setF({ ...f, username: savedProfile.username });
      setAvatar(null); setBg(null); setMusic(null); setClearBg(false); setClearMusic(false);
      toast.success(r.message);
      void qc.invalidateQueries({ queryKey: ["profile-id", userId] });
      void qc.invalidateQueries({ queryKey: ["profile", savedProfile.username] });
      if (p?.username && p.username !== savedProfile.username) {
        void qc.invalidateQueries({ queryKey: ["profile", p.username] });
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save."),
  });

  if (!p) return <main className="p-10 text-sm text-muted-foreground">Your profile is still being set up. Refresh in a moment.</main>;

  return (
    <main className="mx-auto max-w-5xl px-5 py-14">
      <h1 className="flex items-center gap-2 font-display text-3xl font-extrabold sm:text-5xl">YOUR PROFILE. {p.verified && <VerifiedBadge className="size-7" />}</h1>
      <Link to="/u/$username" params={{ username: p.username }} className="mt-2 inline-block text-xs tracking-wider text-muted-foreground underline">VIEW PUBLIC PROFILE</Link>
      {p.suspended && <p className="mt-4 border border-destructive p-3 text-sm">Your account is paused while our safety team reviews it.</p>}

      <form className="mt-8 grid gap-10 lg:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
        <fieldset disabled={submit.isPending} className="contents">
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
            <FilePick accept="audio/*" onPick={(file) => { setMusic(file); setClearMusic(false); }}>{music ? music.name.slice(0, 24) : "UPLOAD SONG"}</FilePick>
            {(p.music_path || music) && <button type="button" onClick={() => { setMusic(null); setClearMusic(true); }} className="text-xs underline">REMOVE SONG</button>}
            {p.music_status === "pending" && <span className="text-[11px] text-muted-foreground">Waiting for a moderator</span>}
          </div>
          <label className={label}>SONG NAME<input value={f.music_title} maxLength={100} onChange={(e) => set("music_title")(e.target.value)} className={`${field} mt-1`} /></label>
        </div>

        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold tracking-wider">COLORS & BACKGROUND</h2>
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

        <Button disabled={submit.isPending} className="h-auto w-full rounded-full py-3 text-xs font-bold tracking-wider lg:col-span-2">
          {submit.isPending ? "SAFETY CHECK…" : "SAVE PROFILE"}
        </Button>
        </fieldset>
      </form>

      <h2 className="mt-16 font-display text-lg font-bold tracking-wider">YOUR POSTS & STORIES</h2>
      <p className="mt-1 text-xs text-muted-foreground">Tap the trash icon to delete one.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(mine.data ?? []).map((post) => <PostCard key={post.id} post={post} />)}
      </div>
      {mine.data?.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Nothing yet — share your first post from the feed.</p>}

      <h2 className="mt-16 font-display text-lg font-bold tracking-wider">SHARED MUSIC LIBRARY</h2>
      <p className="mt-1 text-xs text-muted-foreground">Upload music you have the rights to share. It becomes available to everyone to add to their posts.</p>
      <div className="mt-6">
        <MusicSelection client={supabase} currentUserId={userId} />
      </div>

      <h2 className="mt-16 font-display text-lg font-bold tracking-wider">ACCOUNT, MESSAGING & SUPPORT</h2>
      <div className="mt-6">
        <AccountSettingsPanel supabase={supabase} currentUserId={userId} onAccountDeleted={() => { window.location.href = "/"; }} />
      </div>
      {phoneRecoveryAvailable && <PhoneVerification client={supabase} Button={Button} />}
    </main>
  );
}
