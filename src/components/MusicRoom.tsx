import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, ImagePlus, Pause, Play, Plus, Search, Shuffle, SkipBack, SkipForward, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MUSIC_ACCEPT, musicUploadMime } from "@/lib/upload-media";
import { COVER_BUCKET, squareCover } from "@/lib/track-covers";
import { ReportForm } from "@/components/ReportForm";
import { useUnblockedFor } from "@/lib/blocks";
import { reportContent } from "@/lib/posts.functions";
import { removeTrack, removeTrackCover, setTrackCover } from "@/lib/track-covers.functions";
import { CLIP_SECONDS, clipEnded, clipLength } from "@/lib/song-clip";
import { useLookOf } from "@/lib/owner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export type Song = { id: string; title: string; artist: string; storage_path: string; uploader_id?: string | null; /** Its album cover, ready to show. */ cover?: string | null };
type CoverRow = { path: string };
type SongRow = Omit<Song, "cover"> & { cover: CoverRow | CoverRow[] | null };
function withCover({ cover, ...song }: SongRow): Song {
  const path = (Array.isArray(cover) ? cover[0] : cover)?.path;
  return { ...song, cover: path ? supabase.storage.from(COVER_BUCKET).getPublicUrl(path).data.publicUrl : null };
}
const PAGE = 50, MAX_BYTES = 50 * 1024 * 1024;
// Text on these is always black.
const LABELS = ["#ff5fa2", "#ffd400", "#3ddcff", "#8dff6e", "#ff8a3d", "#b79bff"];
/** A song keeps its color everywhere, worked out from its id. */
export const colorOf = (id: string) => LABELS[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % LABELS.length]!;
const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

function Record({ color, spinning, title, cover, className = "" }: { color: string; spinning: boolean; title?: string; cover?: string | null; className?: string }) {
  return (
    <span aria-hidden data-paused={!spinning} className={`wc-vinyl wc-disc grid aspect-square place-items-center rounded-full ${className}`}>
      <span className={`relative grid place-items-center overflow-hidden rounded-full text-center text-black ${cover ? "size-[50%]" : "size-[36%]"}`} style={{ background: color }}>
        {cover ? <><img src={cover} alt="" decoding="async" className="size-full object-cover" /><span className="absolute size-[9%] rounded-full bg-black ring-1 ring-white/50" /></> : title ? <span className="line-clamp-2 px-2 font-display text-[clamp(8px,2.4vw,13px)] font-extrabold leading-tight">{title}</span> : null}
      </span>
    </span>
  );
}

function CoverPick({ picture, onPick, onBusy }: { picture: string | null; onPick: (picture: string) => void; onBusy?: (busy: boolean) => void }) {
  const [opening, setOpening] = useState(false);
  const choose = async (file?: File) => {
    if (!file) return;
    setOpening(true); onBusy?.(true);
    try { onPick(await squareCover(file)); } catch (e) { problem(e); } finally { setOpening(false); onBusy?.(false); }
  };
  return <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-current px-4 text-center text-sm font-bold focus-within:outline-2"><ImagePlus aria-hidden className="size-5 shrink-0" />{opening ? "Opening…" : picture ? "Choose a different cover" : "Add an album cover"}<input type="file" aria-label="Album cover" accept="image/*" className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} /></label>;
}

/** Try a cover on the sleeve and the record before saving it. */
function CoverEditor({ song, onClose, onSaved }: { song: Song; onClose: () => void; onSaved: () => void }) {
  const [picture, setPicture] = useState<string | null>(null);
  const work = useMutation({
    mutationFn: (remove: boolean) => (remove ? removeTrackCover({ data: { trackId: song.id } }) : setTrackCover({ data: { trackId: song.id, picture: picture! } })),
    onSuccess: (_r, remove) => { toast.success(remove ? "Cover removed." : "Your cover is on."); onSaved(); onClose(); },
    onError: problem,
  });
  const color = colorOf(song.id), shown = picture ?? song.cover;
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !work.isPending) onClose(); }}>
      <DialogContent className="w-[92vw] max-w-sm grid-cols-1 gap-4 rounded-3xl p-5">
        <DialogTitle className="truncate pr-8 font-display text-2xl font-extrabold">{song.title}</DialogTitle>
        <DialogDescription className="sr-only">Pick an album cover for this song</DialogDescription>
        <span className="relative mx-auto block aspect-[1.45] w-full">
          <span className="absolute inset-y-[4%] right-0 aspect-square"><Record color={color} cover={shown} title={song.title} spinning className="size-full" /></span>
          <Sleeve song={song} cover={shown} className="absolute inset-y-0 left-0 aspect-square" />
        </span>
        <CoverPick picture={shown ?? null} onPick={setPicture} />
        <button type="button" disabled={!picture || work.isPending} onClick={() => work.mutate(false)} className="min-h-12 rounded-full bg-foreground text-sm font-bold text-background disabled:opacity-40">{work.isPending ? "Saving…" : "Save cover"}</button>
        {song.cover && !picture && <button type="button" disabled={work.isPending} onClick={() => work.mutate(true)} className="min-h-11 text-sm underline">Remove cover</button>}
      </DialogContent>
    </Dialog>
  );
}

/** The square a record comes in: its album cover, or its title on its color. */
function Sleeve({ song, cover, className = "" }: { song: Song; cover?: string | null; className?: string }) {
  return (
    <span className={`wc-sleeve-cover overflow-hidden rounded-lg text-left text-black ${className}`} style={{ "--sleeve": colorOf(song.id) } as CSSProperties}>
      {cover ? <img src={cover} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : <span className="m-3 line-clamp-3 break-words font-display text-lg font-extrabold leading-[1.05] sm:text-xl">{song.title}</span>}
    </span>
  );
}

function Publish({ userId, onDone }: { userId: string; onDone: () => void }) {
  const [title, setTitle] = useState(""), [artist, setArtist] = useState(""), [rights, setRights] = useState(false), [file, setFile] = useState<File | null>(null), [picture, setPicture] = useState<string | null>(null), [opening, setOpening] = useState(false);
  const send = useMutation({
    mutationFn: async () => {
      if (!file || !title.trim() || !rights) throw new Error("Add a title, audio and permission to share it.");
      if (file.size <= 0 || file.size > MAX_BYTES) throw new Error("Audio can be up to 50 MB.");
      const mime = musicUploadMime(file);
      if (!mime) throw new Error("Choose MP3, M4A, WAV, Ogg or WebM audio.");
      const path = `${userId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const up = await supabase.storage.from("wc3-music").upload(path, file, { contentType: mime });
      if (up.error) throw new Error(up.error.message);
      const row = await supabase.from("wc3_tracks" as never).insert({ uploader_id: userId, rights_confirmed: true, title: title.trim(), artist: artist.trim(), storage_path: path } as never).select("id").single();
      if (row.error) { await supabase.storage.from("wc3-music").remove([path]); throw new Error(row.error.message); }
      // The song is in either way. A cover that didn't work can be added again from its sleeve.
      if (!picture) return null;
      return setTrackCover({ data: { trackId: (row.data as unknown as { id: string }).id, picture } }).then(() => null, (e: unknown) => (e instanceof Error ? e.message : "Try again."));
    },
    onSuccess: (coverTrouble) => { toast.success("Your song is in the library."); if (coverTrouble) toast.error(`The cover didn't save. ${coverTrouble}`); onDone(); },
    onError: problem,
  });
  const field = "h-12 w-full rounded-xl border-0 bg-white px-4 text-base text-black placeholder:text-black/55";
  return (
    <form className="wc-tg-rise mt-4 grid gap-3 rounded-3xl bg-[#ffd400] p-5 text-black" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <h2 className="font-display text-2xl font-extrabold leading-none">Add a song</h2>
      <input aria-label="Song title" maxLength={120} placeholder="Song title" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
      <input aria-label="Artist" maxLength={120} placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} className={field} />
      <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-black px-4 text-center text-sm font-bold focus-within:outline-2"><span className="truncate">{file?.name ?? "Choose the audio file"}</span><input type="file" aria-label="Audio file" accept={MUSIC_ACCEPT} className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      <div className="flex items-center gap-3">
        {picture && <img src={picture} alt="Your album cover" className="size-20 shrink-0 rounded-lg object-cover" />}
        <div className="grid min-w-0 flex-1"><CoverPick picture={picture} onPick={setPicture} onBusy={setOpening} /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="size-5 accent-black" />I have permission to share this audio</label>
      <p className="text-xs">On this page, and in posts and stories, people hear the first {CLIP_SECONDS} seconds.</p>
      <button type="submit" disabled={send.isPending || opening || !rights || !file || !title.trim()} className="min-h-12 rounded-full bg-black text-sm font-bold text-white disabled:opacity-40">{send.isPending ? "Adding…" : "Put it in the library"}</button>
    </form>
  );
}

/** The music library as a record player: pick a sleeve and the record on top starts to spin. */
export function MusicRoom({ userId }: { userId: string | null }) {
  const qc = useQueryClient();
  const audio = useRef<HTMLAudioElement>(null);
  const [tab, setTab] = useState<"all" | "saved">("all"), [query, setQuery] = useState(""), [adding, setAdding] = useState(false);
  const [covering, setCovering] = useState<Song | null>(null), runsApp = !!useLookOf(userId);
  const [picked, setNow] = useState<Song | null>(null), [playing, setPlaying] = useState(false), [time, setTime] = useState(0), [length, setLength] = useState(0), [getting, setGetting] = useState(false);
  // Only the last song tapped may start, however slowly the others arrive.
  const wanted = useRef<string | null>(null), links = useRef(new Map<string, { url: string; at: number }>());
  const saves = useQuery({ queryKey: ["music-saves", userId], enabled: !!userId, staleTime: 60_000, retry: false, queryFn: async () => { const r = await supabase.from("wc6_music_saves" as never).select("track_id").eq("user_id", userId!).order("created_at", { ascending: false }); if (r.error) throw new Error("Couldn't load your saved songs."); return ((r.data ?? []) as { track_id: string }[]).map((x) => x.track_id); } });
  const saved = saves.data ?? [], words = query.trim().replace(/[%_]/g, ""), savedKey = tab === "saved" ? saved.join() : "";
  const list = useInfiniteQuery({
    queryKey: ["music-room", tab, words, savedKey], enabled: tab === "all" || saves.isSuccess, staleTime: 60_000, retry: false, initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      if (tab === "saved" && !saved.length) return [];
      let q = supabase.from("wc3_tracks" as never).select("id,title,artist,storage_path,uploader_id,cover:wc85_track_covers(path)").order("created_at", { ascending: false }).range(pageParam, pageParam + PAGE - 1);
      if (words) q = q.ilike("title", `%${words}%`);
      if (tab === "saved") q = q.in("id", saved);
      const r = await q;
      if (r.error) throw new Error("Couldn't load the music.");
      return ((r.data ?? []) as unknown as SongRow[]).map(withCover);
    },
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  });
  // The list has the newest cover, so the song that's playing takes it from there.
  const { keep } = useUnblockedFor(userId);
  const songs = keep(list.data?.pages.flat() ?? [], (s) => s.uploader_id), now = songs.find((s) => s.id === picked?.id) ?? picked, top = now ?? songs[0] ?? null;
  const [asking, setAsking] = useState<string | null>(null);
  const report = useMutation({
    mutationFn: ({ song, why }: { song: Song; why: string }) => reportContent({ data: { profileId: song.uploader_id!, reason: `${why} (their song "${song.title.slice(0, 80)}" in the music library, ${song.id})` } }),
    onSuccess: () => { setAsking(null); toast.success("Thanks. A moderator will check that song."); }, onError: problem,
  });
  const takeDown = useMutation({
    mutationFn: (song: Song) => removeTrack({ data: { trackId: song.id } }),
    onSuccess: (_, song) => { if (picked?.id === song.id) { wanted.current = null; audio.current?.pause(); setNow(null); } toast.success("That song is gone."); void qc.invalidateQueries({ queryKey: ["music-room"] }); }, onError: problem,
  });
  const save = useMutation({
    mutationFn: async (song: Song) => {
      const on = saved.includes(song.id), table = supabase.from("wc6_music_saves" as never);
      const r = on ? await table.delete().eq("user_id", userId!).eq("track_id", song.id) : await table.insert({ user_id: userId, track_id: song.id } as never);
      if (r.error) throw new Error("Couldn't save that song.");
    },
    onMutate: (song: Song) => { qc.setQueryData<string[]>(["music-saves", userId], (all = []) => (all.includes(song.id) ? all.filter((id) => id !== song.id) : [song.id, ...all])); },
    onError: problem, onSettled: () => void qc.invalidateQueries({ queryKey: ["music-saves", userId] }),
  });

  async function play(song: Song) {
    const player = audio.current;
    if (!player) return;
    if (now?.id === song.id && player.src) { if (player.paused) await player.play().catch(() => undefined); else player.pause(); return; }
    wanted.current = song.id;
    player.pause(); setNow(song); setTime(0); setLength(0); setGetting(true);
    try {
      let link = links.current.get(song.id);
      if (!link || Date.now() - link.at > 50 * 60_000) {
        const r = await supabase.storage.from("wc3-music").createSignedUrl(song.storage_path, 3600);
        if (r.error || !r.data) throw new Error("This song couldn't load.");
        link = { url: r.data.signedUrl, at: Date.now() }; links.current.set(song.id, link);
      }
      if (wanted.current !== song.id) return;
      player.src = link.url;
      await player.play();
    } catch (e) {
      if (wanted.current === song.id && !(e instanceof DOMException && (e.name === "AbortError" || e.name === "NotAllowedError"))) problem(e instanceof DOMException ? new Error("This song couldn't play.") : e);
    } finally { if (wanted.current === song.id) setGetting(false); }
  }
  const step = (by: number) => { if (!songs.length) return; const at = songs.findIndex((s) => s.id === now?.id); void play(songs[(at + by + songs.length) % songs.length]!); };
  const shuffle = () => { const rest = songs.filter((s) => s.id !== now?.id), next = rest[Math.floor(Math.random() * rest.length)] ?? songs[0]; if (next) void play(next); };
  useEffect(() => { const player = audio.current; return () => { player?.pause(); }; }, []);

  const color = top ? colorOf(top.id) : LABELS[0]!, round = "grid size-12 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-40";
  return (
    <div className={now ? "pb-24" : ""}>
      <audio ref={audio} preload="none" onPlay={(e) => { setPlaying(true); document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((m) => { if (m !== e.currentTarget) m.pause(); }); }} onPause={() => setPlaying(false)} onEnded={() => step(1)} onLoadedMetadata={(e) => setLength(clipLength(e.currentTarget.duration))} onTimeUpdate={(e) => { if (clipEnded(e.currentTarget)) { setTime(0); step(1); } else setTime(e.currentTarget.currentTime); }} />

      <section aria-label="Record player" className="relative isolate overflow-hidden rounded-3xl p-5 text-black transition-colors duration-700 sm:p-10" style={{ background: color }}>
        <h1 className="relative z-10 font-display text-[clamp(2.5rem,12.8vw,5.5rem)] font-extrabold leading-[0.85] tracking-tight">MUSIC.</h1>
        <div className="relative mx-auto mt-4 w-full max-w-md sm:absolute sm:-right-10 sm:top-1/2 sm:mt-0 sm:w-[26rem] sm:-translate-y-1/2">
          <button type="button" aria-label={top ? `${playing ? "Pause" : "Play"} ${top.title}` : "No songs yet"} disabled={!top || getting} onClick={() => top && void play(top)} className="block w-full rounded-full transition-transform active:scale-[0.98]"><Record color={color} cover={top?.cover} spinning={playing} title={top?.title} className="w-full" /></button>
          <span aria-hidden data-on={playing} className="wc-tonearm absolute -top-2 right-[4%] h-[46%] w-3" />
        </div>
        <div className="relative z-10 mt-5 sm:mt-24 sm:max-w-[48%]">
          <p className="line-clamp-2 break-words font-display text-2xl font-extrabold leading-tight sm:text-4xl">{top?.title ?? "Nothing here yet"}</p>
          <p className="mt-1 truncate text-base">{top?.artist || (top ? "Unknown artist" : "Add the first song.")}</p>
          <div className="mt-4 flex items-center gap-2">
            <button type="button" aria-label={playing ? "Pause" : "Play"} disabled={!top || getting} onClick={() => top && void play(top)} className={`${round} size-14 bg-black text-white`}>{playing ? <Pause aria-hidden className="size-6 fill-current" /> : <Play aria-hidden className="size-6 fill-current" />}</button>
            <button type="button" aria-label="Shuffle" disabled={songs.length < 2} onClick={shuffle} className={`${round} border-2 border-black`}><Shuffle aria-hidden className="size-5" /></button>
            {userId && top && <button type="button" aria-label={`${saved.includes(top.id) ? "Unsave" : "Save"} this song`} aria-pressed={saved.includes(top.id)} disabled={save.isPending} onClick={() => save.mutate(top)} className={`${round} border-2 border-black ${saved.includes(top.id) ? "bg-black text-white" : ""}`}><Bookmark aria-hidden className={`size-5 ${saved.includes(top.id) ? "fill-current" : ""}`} /></button>}
            <span aria-hidden data-paused={!playing} className="wc-eq ml-2 flex h-9 items-end gap-1">{Array.from({ length: 7 }, (_, i) => <i key={i} />)}</span>
          </div>
        </div>
      </section>

      <div className="mt-5 flex items-center gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full border border-border bg-card px-4 focus-within:border-foreground"><Search aria-hidden className="size-[18px] shrink-0 text-muted-foreground" /><input aria-label="Search songs" placeholder="Search songs" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-base outline-none" /></label>
        {userId ? <button type="button" aria-label={adding ? "Close" : "Add a song"} aria-expanded={adding} onClick={() => setAdding((v) => !v)} className={`${round} shrink-0 bg-foreground text-background`}><Plus aria-hidden className={`size-5 transition-transform duration-300 ${adding ? "rotate-45" : ""}`} /></button>
          : <Link to="/auth" className="grid h-12 shrink-0 place-items-center rounded-full bg-foreground px-5 text-xs font-bold text-background">Sign in to add</Link>}
      </div>
      {adding && userId && <Publish userId={userId} onDone={() => { setAdding(false); setTab("all"); setQuery(""); void qc.invalidateQueries({ queryKey: ["music-room"] }); }} />}
      {userId && <div role="tablist" aria-label="Music" className="mt-4 flex w-fit rounded-full border border-border bg-card p-1">{(["all", "saved"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-10 rounded-full px-4 text-[13px] font-bold transition-colors ${tab === t ? "bg-foreground text-background" : ""}`}>{t === "all" ? "Everyone's" : "Saved"}</button>)}</div>}

      {(list.isPending || (tab === "saved" && saves.isPending)) && !list.isError && <div role="status" aria-label="Loading" className="wc-tg-wait mt-5 h-48 rounded-3xl bg-card" />}
      {(list.isError || saves.isError) && <p role="alert" className="mt-5 text-sm">Couldn't load the music. Try again in a moment.</p>}
      {list.data && !songs.length && <p className="mt-5 text-sm text-muted-foreground">{words ? "No songs match that." : tab === "saved" ? "No saved songs yet." : "No songs yet."}</p>}
      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
        {songs.map((s) => {
          const on = now?.id === s.id, spinning = on && playing;
          return (
            <li key={s.id} className="relative min-w-0">
              {/* The record slides out of its sleeve while it plays. */}
              <button type="button" aria-label={`${spinning ? "Pause" : "Play"} ${s.title}${s.artist ? ` by ${s.artist}` : ""}`} onClick={() => void play(s)} data-on={on} className="wc-sleeve relative block aspect-[100/86] w-full pr-[14%]" style={{ "--sleeve": colorOf(s.id) } as CSSProperties}>
                <span className="wc-sleeve-disc absolute inset-y-[5%] right-[2%] aspect-square"><Record color={colorOf(s.id)} cover={s.cover} spinning={spinning} className="size-full" /></span>
                <span className="relative block size-full">
                  <Sleeve song={s} cover={s.cover} className="block size-full" />
                  <span className="absolute bottom-3 left-3 grid size-9 place-items-center rounded-full bg-black text-white">{spinning ? <Pause aria-hidden className="size-4 fill-current" /> : <Play aria-hidden className="size-4 fill-current" />}</span>
                </span>
              </button>
              {userId && (runsApp || s.uploader_id === userId) && <span className="pointer-events-none absolute inset-x-0 top-0 aspect-[100/86] pr-[14%]"><span className="relative block size-full"><button type="button" aria-label={`${s.cover ? "Change" : "Add"} the cover for ${s.title}`} onClick={() => setCovering(s)} className="pointer-events-auto absolute bottom-2 right-2 grid size-11 place-items-center rounded-full bg-white text-black shadow-md transition-transform active:scale-90"><ImagePlus aria-hidden className="size-5" /></button></span></span>}
              <div className="mt-2 flex items-start gap-1">
                <p className="min-w-0 flex-1 text-sm"><span className="block truncate font-bold">{s.title}</span><span className="block truncate text-xs text-muted-foreground">{s.artist || "Unknown artist"}</span></p>
                {userId && <button type="button" aria-label={`${saved.includes(s.id) ? "Unsave" : "Save"} ${s.title}`} aria-pressed={saved.includes(s.id)} disabled={save.isPending} onClick={() => save.mutate(s)} className="grid size-10 shrink-0 place-items-center rounded-full transition-transform active:scale-90"><Bookmark aria-hidden className={`size-[18px] ${saved.includes(s.id) ? "fill-current" : ""}`} /></button>}
              </div>
              {userId && (runsApp || s.uploader_id === userId
                ? <button type="button" aria-label={`Take down ${s.title}`} disabled={takeDown.isPending} onClick={() => { if (confirm(`Take down "${s.title}" for good? It comes off every post that uses it.`)) takeDown.mutate(s); }} className="min-h-9 text-xs text-muted-foreground underline">Take down</button>
                : s.uploader_id && <button type="button" aria-label={`Report ${s.title}`} aria-expanded={asking === s.id} onClick={() => setAsking(asking === s.id ? null : s.id)} className="min-h-9 text-xs text-muted-foreground underline">Report</button>)}
              {asking === s.id && <ReportForm busy={report.isPending} onCancel={() => setAsking(null)} onSend={(why) => report.mutate({ song: s, why })} />}
            </li>
          );
        })}
      </ul>
      {list.hasNextPage && <button type="button" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} className="mx-auto mt-8 block min-h-12 rounded-full border border-border px-7 text-sm font-bold disabled:opacity-50">{list.isFetchingNextPage ? "Loading…" : "More songs"}</button>}

      {covering && <CoverEditor song={covering} onClose={() => setCovering(null)} onSaved={() => void qc.invalidateQueries({ queryKey: ["music-room"] })} />}
      {now && (
        <div role="region" aria-label="Now playing" className="wc-tg-rise fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-xl overflow-hidden rounded-2xl text-black shadow-2xl" style={{ background: colorOf(now.id) }}>
          <div className="flex items-center gap-1 p-2 pr-1">
            <Record color={colorOf(now.id)} cover={now.cover} spinning={playing} className="size-12 shrink-0" />
            <p className="ml-2 min-w-0 flex-1 text-sm leading-tight"><span className="block truncate font-bold">{now.title}</span><span className="block truncate text-xs tabular-nums">{clock(time)} of {clock(length)}</span></p>
            <button type="button" aria-label="Previous song" onClick={() => step(-1)} className="grid size-10 shrink-0 place-items-center"><SkipBack aria-hidden className="size-5 fill-current" /></button>
            <button type="button" aria-label={playing ? "Pause song" : "Play song"} disabled={getting} onClick={() => void play(now)} className="grid size-11 shrink-0 place-items-center rounded-full bg-black text-white">{playing ? <Pause aria-hidden className="size-5 fill-current" /> : <Play aria-hidden className="size-5 fill-current" />}</button>
            <button type="button" aria-label="Next song" onClick={() => step(1)} className="grid size-10 shrink-0 place-items-center"><SkipForward aria-hidden className="size-5 fill-current" /></button>
            <button type="button" aria-label="Close player" onClick={() => { wanted.current = null; audio.current?.pause(); audio.current?.removeAttribute("src"); setNow(null); setGetting(false); }} className="grid size-9 shrink-0 place-items-center"><X aria-hidden className="size-4" /></button>
          </div>
          <input type="range" aria-label="Seek" min={0} max={length || 1} step="any" disabled={!length} value={Math.min(time, length || 1)} onChange={(e) => { const t = Number(e.target.value); if (audio.current) audio.current.currentTime = t; setTime(t); }} className="wc-seek block w-full" style={{ "--at": `${length ? (time / length) * 100 : 0}%` } as CSSProperties} />
        </div>
      )}
    </div>
  );
}
