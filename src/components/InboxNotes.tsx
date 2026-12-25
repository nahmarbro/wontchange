import { clipEnded } from "@/lib/song-clip";
import { detectAvatarCutout } from "@/lib/avatar-transparency";
import { LibrarySongPicker, type LibraryTrack } from "@/components/LibrarySongPicker";
import { MusicLinkChip, MusicLinkPicker } from "@/components/MusicLinkPicker";
import { parseMusicLink } from "@/lib/music-links";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowUp, Play, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { ago } from "@/lib/ago";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { deleteOwnInboxNote, getContactInboxNotes, getInboxNoteSong, getOwnInboxNote, publishInboxNote } from "@/lib/notes.functions";
import { supabase } from "@/integrations/supabase/client";
import { NOTE_PHOTO_BUCKET, NOTE_PHOTO_MAX_BYTES } from "@/lib/notes-photo";
import { profileByIdQuery } from "@/lib/profiles";
import { isNoteActive, NOTE_MAX_LENGTH, type NoteDraft } from "@/lib/notes-model";

const emojis = [
  { value: "✨", label: "Sparkles" },
  { value: "🖤", label: "Black heart" },
  { value: "🎵", label: "Music note" },
  { value: "😂", label: "Laughing face" },
  { value: "🔥", label: "Fire" },
  { value: "👀", label: "Eyes" },
];

// Text on these is always black. Everybody keeps the same one.
const PAPER = ["#ffe066", "#ff9ac6", "#8fe3ff", "#b8f58a", "#cdb6ff", "#ffb480"];
const paperOf = (id: string) => PAPER[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % PAPER.length]!;
type Shared = { user_id: string; username: string; avatar_url?: string | null; body: string; expires_at: string; photo_url?: string | null; song_title?: string | null; music_link?: Parameters<typeof MusicLinkChip>[0]["link"] | null };

/** One note, big. Answering it sends them a message. */
function NoteOpen({ note, onClose, onChat }: { note: Shared; onClose: () => void; onChat: ((chatId: string) => void) | undefined }) {
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: async (words: string) => {
      const chat = await supabase.rpc("wc3_create_chat" as never, { p_users: [note.user_id], p_title: "" } as never);
      if (chat.error) throw new Error(chat.error.message);
      const said = note.body.length > 80 ? `${note.body.slice(0, 80)}…` : note.body;
      const sent = await supabase.rpc("wc3_send" as never, { p_chat: chat.data, p_body: `About your note "${said}"\n${words}`, p_voice: null, p_seconds: null } as never);
      if (sent.error) throw new Error(sent.error.message);
      return chat.data as unknown as string;
    },
    onSuccess: (chatId) => { toast.success(`Sent to @${note.username}.`); onClose(); onChat?.(chatId); },
    onError: (e: unknown) => { toast.error(e instanceof Error ? e.message : "Couldn't send that. Try again."); },
  });
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`Note from @${note.username}`} className="fixed inset-0 z-50 grid grid-cols-1 place-items-center overflow-y-auto bg-black/80 p-4" onClick={onClose}>
      <div className="wc-tg-rise w-full max-w-sm rounded-3xl p-5 text-black" style={{ background: paperOf(note.user_id) }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <Link to="/u/$username" params={{ username: note.username }} className="flex min-w-0 flex-1 items-center gap-3"><NoteAvatar src={note.avatar_url ?? null} name={note.username} small /><span className="min-w-0"><span className="block truncate font-bold">@{note.username}</span><span className="text-xs">{ago(new Date(Date.parse(note.expires_at) - 86_400_000).toISOString())}</span></span></Link>
          <button type="button" autoFocus aria-label="Close note" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full bg-black text-white"><X aria-hidden className="size-5" /></button>
        </div>
        <p className="mt-5 whitespace-pre-wrap break-words font-display text-2xl font-extrabold leading-tight">{note.body}</p>
        {note.photo_url && <img src={note.photo_url} alt={`Photo on @${note.username}'s note`} className="mt-4 max-h-[45dvh] w-full rounded-2xl object-contain" />}
        {note.song_title && <NoteSong ownerId={note.user_id} title={note.song_title} />}
        {note.music_link && <MusicLinkChip link={note.music_link} compact />}
        <div className="mt-5 flex justify-between" role="group" aria-label="Quick answers">{["❤️", "😂", "🔥", "😮", "😢", "👀"].map((e) => <button key={e} type="button" aria-label={`Send ${e}`} disabled={send.isPending} onClick={() => send.mutate(e)} className="grid h-11 min-w-0 flex-1 place-items-center rounded-full text-2xl transition-transform hover:scale-125 active:scale-150 disabled:opacity-40">{e}</button>)}</div>
        <form className="mt-3 flex items-center gap-2 rounded-full bg-white p-1.5" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(text.trim()); }}>
          <input aria-label={`Message @${note.username}`} maxLength={500} placeholder="Say something back" value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-black/55" />
          <button type="submit" aria-label="Send" disabled={send.isPending || !text.trim()} className="grid size-11 shrink-0 place-items-center rounded-full bg-black text-white disabled:opacity-40"><ArrowUp aria-hidden className="size-5" /></button>
        </form>
      </div>
    </div>
  );
}

export function InboxNotes({ userId, onChat }: { userId: string; /** Called with the chat an answer went to. */ onChat?: (chatId: string) => void }) {
  const [reading, setReading] = useState<Shared | null>(null);
  const [draft, setDraft] = useState("");
  const [audience, setAudience] = useState<NoteDraft["audience"]>("self");
  const [editing, setEditing] = useState(false);
  const [includeMusic, setIncludeMusic] = useState(false);
  const [track, setTrack] = useState<LibraryTrack | null>(null);
  const [musicLink, setMusicLink] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [now, setNow] = useState(Date.now);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const qc = useQueryClient();
  const { data: profile } = useQuery(profileByIdQuery(userId));
  const approvedSong = profile?.music_status === "approved" && profile.music_path;
  const key = ["inbox-note", userId];
  const note = useQuery({ queryKey: key, queryFn: () => getOwnInboxNote(), refetchInterval: 15_000 });
  const shared = useQuery({ queryKey: ["shared-inbox-notes", userId], queryFn: () => getContactInboxNotes(), refetchInterval: 15_000 });
  const publish = useMutation({
    mutationFn: async () => {
      if (musicLink.trim() && !track && !includeMusic && !parseMusicLink(musicLink)) throw new Error("That isn't a SoundCloud or Spotify song link.");
      let photoPath: string | undefined;
      if (photo) {
        photoPath = `${userId}/${crypto.randomUUID()}.${photo.type === "image/gif" ? "gif" : photo.type === "image/png" ? "png" : "jpg"}`;
        const { error } = await supabase.storage.from(NOTE_PHOTO_BUCKET).upload(photoPath, photo, { contentType: photo.type });
        if (error) throw new Error("Could not upload this note photo.");
      }
      return publishInboxNote({ data: { text: draft, audience, includeMusic: Boolean(approvedSong && includeMusic && !track), trackId: track?.id, ...(musicLink.trim() && !track && !includeMusic ? { musicLink: musicLink.trim() } : {}), photoPath, keepPhoto } });
    },
    onSuccess: () => {
      setDraft("");
      setPhoto(null);
      setTrack(null);
      setMusicLink("");
      setEditing(false);
      setSaveMessage("Note saved.");
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteOwnInboxNote(),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); },
  });

  useEffect(() => {
    const after = [
      note.data?.expires_at,
      ...(shared.data ?? []).map(({ expires_at }) => expires_at),
    ].filter((expiry): expiry is string => !!expiry && isNoteActive(expiry, now));
    if (!after.length) return;
    const nextExpiry = Math.min(...after.map(Date.parse));
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [note.data, shared.data, now]);

  const currentNote = note.data && isNoteActive(note.data.expires_at, Math.max(now, Date.now())) ? note.data : null;

  function addEmoji(value: string) {
    const input = textarea.current;
    if (!input) return;
    const { selectionStart, selectionEnd } = input;
    const next = draft.slice(0, selectionStart) + value + draft.slice(selectionEnd);
    if (next.length > NOTE_MAX_LENGTH) return;
    setDraft(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(selectionStart + value.length, selectionStart + value.length);
    });
  }

  function toggleEditor() {
    publish.reset();
    setSaveMessage("");
    setPhoto(null);
    setPhotoError("");
    if (!editing) {
      setDraft(currentNote?.body ?? "");
      setIncludeMusic(Boolean(currentNote?.song_title));
      setKeepPhoto(Boolean(currentNote?.has_photo));
      setAudience(currentNote?.audience === "contacts" ? "contacts" : "self");
    }
    setEditing(!editing);
  }

  return (
    <section aria-label="Inbox notes" className="mb-2 min-w-0 py-2">
      <div className="flex items-center justify-between gap-3 px-2">
        <h2 className="font-display text-[28px] font-extrabold leading-none tracking-tight">Notes</h2>
        <button type="button" onClick={toggleEditor} className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-5 text-[13px] font-bold transition-transform active:scale-95">
          {editing ? "Cancel" : currentNote ? "Edit note" : "+ Your note"}
        </button>
      </div>
      {note.isPending && <p className="px-2 text-xs">Loading notes…</p>}
      {note.error && <p role="alert" className="px-2 text-xs">Could not load your current note. <button type="button" className="underline" onClick={() => void note.refetch()}>Retry</button></p>}
      {saveMessage && <p role="status" className="px-2 text-xs">{saveMessage}</p>}
      {shared.error && <p role="alert" className="px-2 text-xs">Shared notes unavailable.</p>}
      <div className="wc-feed-row flex items-end gap-2 overflow-x-auto overscroll-x-contain px-2 pb-3 pt-3">
        <article className="flex w-32 shrink-0 flex-col items-center">
          <button type="button" aria-label={currentNote ? "Edit your note" : "Create your note"} onClick={toggleEditor} className="flex w-full flex-col items-center rounded-2xl transition-transform active:scale-95">
            <NoteBubble body={currentNote?.body || "What's on your mind?"} photo={currentNote?.photo_url} song={currentNote?.song_title || !!currentNote?.music_link} color={currentNote ? paperOf(userId) : null} />
            <span className="relative"><NoteAvatar src={profile?.avatar_url ?? null} name="You" />{!currentNote && <span aria-hidden className="absolute bottom-0 right-0 grid size-7 place-items-center rounded-full border-2 border-background bg-foreground text-background"><Plus className="size-4" /></span>}</span>
            <span className="mt-1.5 text-xs font-medium">Your note</span>
          </button>
          {currentNote && <span className="text-center text-xs text-muted-foreground">{currentNote.audience === "contacts" ? "Mutual followers" : "Only you"}</span>}
          {currentNote?.song_title && <NoteSong key={currentNote.expires_at} ownerId={userId} title={currentNote.song_title} />}
          {currentNote?.music_link && <MusicLinkChip link={currentNote.music_link} compact />}
        </article>
        {shared.data?.filter((item) => isNoteActive(item.expires_at, Math.max(now, Date.now()))).map((item, i) => (
          <article key={item.user_id} className="flex w-32 shrink-0 flex-col items-center">
            <button type="button" aria-label={`Open @${item.username}'s note`} onClick={() => setReading(item as Shared)} className="flex w-full flex-col items-center rounded-2xl transition-transform active:scale-95">
              <NoteBubble body={item.body} photo={item.photo_url} song={!!item.song_title || !!item.music_link} color={paperOf(item.user_id)} delay={i * 0.7} />
              <NoteAvatar src={item.avatar_url ?? null} name={item.username} />
              <span className="mt-1.5 w-full truncate text-center text-xs font-medium">@{item.username}</span>
            </button>
          </article>
        ))}
      </div>
      {reading && <NoteOpen note={reading} onClose={() => setReading(null)} onChat={onChat} />}
      {remove.error && <p role="alert" className="text-xs">{remove.error.message}</p>}
      {editing && (
        <form className="wc-tg-rise mt-3 grid gap-3 rounded-3xl p-5 text-black" style={{ background: paperOf(userId), "--foreground": "#000", "--muted-foreground": "rgb(0 0 0 / 0.7)", "--border": "rgb(0 0 0 / 0.35)", "--background": "#fff", "--card": "#fff" } as CSSProperties} onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim() || publish.isPending || remove.isPending) return;
          setSaveMessage("");
          publish.mutate();
        }}>
                    <textarea ref={textarea} id="inbox-note-body" aria-label="Your note" rows={2} placeholder="What's on your mind?" autoFocus className="w-full resize-none border-0 bg-transparent p-0 font-display text-2xl font-extrabold leading-tight outline-none placeholder:text-black/55" maxLength={NOTE_MAX_LENGTH} value={draft} onChange={(event) => setDraft(event.target.value)} required />
          <div role="group" aria-label="Add an emoji" className="flex flex-wrap gap-1">
            {emojis.map(({ value, label }) => (
              <Button key={value} type="button" variant="ghost" size="icon" className="size-11 rounded-full text-2xl hover:bg-black/10" aria-label={`Add ${label}`} onClick={() => addEmoji(value)}>
                {value}
              </Button>
            ))}
          </div>
          <span className="text-xs tabular-nums">{draft.length}/{NOTE_MAX_LENGTH}. Gone after 24 hours.</span>
          <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-full border border-black px-4 text-xs font-bold focus-within:outline-2">
            Add a photo or GIF
            <input type="file" className="sr-only" accept="image/jpeg,image/png,image/gif" disabled={publish.isPending} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (!["image/jpeg", "image/png", "image/gif"].includes(file.type) || file.size < 1 || file.size > NOTE_PHOTO_MAX_BYTES) {
                setPhotoError("Choose a JPG, PNG or GIF under 2 MB.");
                return;
              }
              setPhotoError("");
              setPhoto(file);
            }} />
          </label>
          {(photo || keepPhoto) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span>{photo?.name ?? "Current photo"}</span>
              <Button type="button" variant="ghost" disabled={publish.isPending} onClick={() => { setPhoto(null); setKeepPhoto(false); }}>
                Remove attached photo
              </Button>
            </div>
          )}
          {photoError && <p role="alert" className="text-xs">{photoError}</p>}
          {approvedSong && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={includeMusic} onChange={(event) => setIncludeMusic(event.target.checked)} />
              Add profile song · {profile.music_title || "Profile song"}
            </label>
          )}
          <LibrarySongPicker value={track} onChange={setTrack} disabled={publish.isPending} />
          {!track && !includeMusic && <MusicLinkPicker value={musicLink} onChange={setMusicLink} disabled={publish.isPending} />}
          <label className="flex flex-wrap items-center gap-2 text-sm font-bold">
            Audience
            <select className="h-11 rounded-full border-0 bg-white px-4 text-base font-medium" value={audience} onChange={(event) => setAudience(event.target.value === "contacts" ? "contacts" : "self")}>
              <option value="self">Only you</option>
              <option value="contacts">Mutual followers</option>
            </select>
          </label>
          <Button type="submit" className="min-h-12 rounded-full bg-black font-bold text-white hover:bg-black" disabled={!draft.trim() || publish.isPending || remove.isPending}>
            {publish.isPending ? "Saving…" : "Save note"}
          </Button>
          {currentNote && <button type="button" className="min-h-11 text-sm underline disabled:opacity-40" disabled={remove.isPending || publish.isPending} onClick={() => { remove.mutate(); setEditing(false); }}>{remove.isPending ? "Removing…" : "Remove my note"}</button>}
          {publish.error && <p role="alert" className="text-xs">{publish.error.message}</p>}
        </form>
      )}
    </section>
  );
}

/** The words over somebody's head. It drifts a little, so the row feels alive. */
function NoteBubble({ body, photo, song, color, delay = 0 }: { body: string; photo?: string | null; song?: unknown; color: string | null; delay?: number }) {
  return (
    <span className={`wc-note relative z-10 mb-[-6px] block w-full rounded-2xl px-3 py-2.5 text-center text-xs font-medium leading-snug ${color ? "text-black" : "border border-dashed border-foreground/50 bg-card text-muted-foreground"}`} style={{ ...(color ? { background: color } : {}), animationDelay: `-${delay}s` }}>
      <span className="line-clamp-3 whitespace-pre-wrap break-words">{body}</span>
      {photo && <img src={photo} alt="" className="mt-2 h-16 w-full rounded-lg object-cover" />}
      {!!song && <span aria-hidden className="wc-note-song mt-1.5 inline-flex items-center gap-1 rounded-full bg-black px-2 py-0.5 text-white"><Play className="size-2.5 fill-current" />song</span>}
      <span aria-hidden className={`absolute -bottom-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 rounded-[3px] ${color ? "" : "border-b border-r border-dashed border-foreground/50 bg-card"}`} style={color ? { background: color } : undefined} />
    </span>
  );
}

function NoteAvatar({ src, name, small = false }: { src: string | null; name: string; small?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [transparentSrc, setTransparentSrc] = useState<string | null>(null);
  useEffect(() => { setFailed(false); let active = true; if (src) void detectAvatarCutout(src).then(ok => { if (active) setTransparentSrc(ok ? src : null); }); return () => { active = false; }; }, [src]);
  const cutout = !!src && transparentSrc === src && !failed;
  return <div className={`grid ${small ? "size-12" : "size-[76px]"} shrink-0 place-items-center ${cutout ? "bg-transparent" : "overflow-hidden rounded-full border border-border bg-muted"}`}>
    {src && !failed ? <img src={src} alt={`${name} profile picture`} loading="lazy" onError={() => setFailed(true)} className={`size-full ${cutout ? "object-contain" : "object-cover"}`} /> : <span aria-hidden="true" className="text-lg font-semibold uppercase">{name.slice(0, 1)}</span>}
  </div>;
}

function NoteSong({ ownerId, title }: { ownerId: string; title: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  async function openPlayer() {
    setBusy(true);
    setUnavailable(false);
    try {
      const signedUrl = await getInboxNoteSong({ data: { ownerId } });
      setUrl(signedUrl);
      setUnavailable(!signedUrl);
    } catch {
      setUnavailable(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      {url ? (
        <audio
          controls
          aria-label={title}
          className="w-full"
          src={url}
          onTimeUpdate={(e) => { if (clipEnded(e.currentTarget)) e.currentTarget.pause(); }}
          onError={() => { setUrl(null); setUnavailable(true); }}
        />
      ) : (
        <button type="button" className="text-left text-xs underline" onClick={() => void openPlayer()} disabled={busy}>
          {busy ? "Loading song…" : `♪ ${title}`}
        </button>
      )}
      {unavailable && <p role="status" className="text-xs">Song unavailable. Tap the title to try again.</p>}
    </div>
  );
}
