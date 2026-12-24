import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronUp, Pause, Play, Plus, SkipBack, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { liveRpc } from "@/components/useLiveRoom";
import { supabase } from "@/integrations/supabase/client";
import type { LiveList, LiveState } from "@/lib/live";
import { Decks, PADS, type MusicLine, type Pad } from "@/lib/live-decks";
import { setLivePrefs, useLivePrefs } from "@/lib/live-prefs";
import { musicEmbed } from "@/lib/music-links";
import { addRadioSong } from "@/lib/radio.functions";
import { openPlayer, type Player } from "@/lib/radio-players";
import { needsJump, sleeveColor, SOURCE_NAME, spotAt, type RadioSource, type RadioState, type RadioWho } from "@/lib/radio";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
type Track = { id: string; title: string; artist: string; storage_path: string };
/** The booth outlives its sheet, so you can close it to read the chat while your mix plays. */
type Desk = { decks: Decks | null; loaded: Record<"a" | "b", Track | null>; pads: ReadonlySet<Pad>; fade: number; tell: (() => void) | null };
const freshDesk = (): Desk => ({ decks: null, loaded: { a: null, b: null }, pads: new Set(), fade: 0, tell: null });
export type RadioHandle = { liveId: string; desk: RefObject<Desk>; data: RadioState; /** Add to this phone's clock to get the server's. */ skew: RefObject<number>; run(fn: string, args: Record<string, unknown>): Promise<boolean>; add(song: { link: string } | { trackId: string }): Promise<boolean>; line(): MusicLine | null };

/** The radio, checked along with the live itself: every few seconds, and right away when somebody changes something. */
export function useRadio(liveId: string, userId: string, beat: LiveState | null, nudge: () => void, line: () => MusicLine | null): RadioHandle | null {
  const [data, setData] = useState<RadioState | null>(null);
  const skew = useRef(0), best = useRef(Infinity), turns = useRef(0), busy = useRef(false), again = useRef(false), on = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    do {
      again.current = false;
      const sent = Date.now();
      try {
        const got = (await liveRpc("wc95_see", { p_live: liveId })) as RadioState | null, trip = Date.now() - sent;
        // The quickest answer gives the best idea of the server's clock.
        if (got && trip <= best.current) { best.current = trip; skew.current = got.now + trip / 2 - Date.now(); }
        on.current = !!got?.on; setData(got);
      } catch { /* The live goes on without a radio. */ }
    } while (again.current);
    busy.current = false;
  }, [liveId]);
  // While it's off, looking every fourth time is plenty.
  useEffect(() => { if (beat && (turns.current++ % 4 === 0 || on.current)) void load(); }, [beat, load]);
  const done = useCallback((work: Promise<unknown>) => work.then(async () => { await load(); nudge(); return true; }, (e: unknown) => { problem(e); return false; }), [load, nudge]);
  const run = useCallback((fn: string, args: Record<string, unknown>) => done(liveRpc(fn, args)), [done]);
  const add = useCallback((song: { link: string } | { trackId: string }) => done(addRadioSong({ data: { liveId, song } })), [done, liveId]);
  const desk = useRef<Desk>(freshDesk());
  const unplug = useCallback(() => { const { decks, tell } = desk.current; decks?.close(); desk.current = { ...freshDesk(), tell }; tell?.(); }, []);
  // Coming off the live, or giving the aux back, unplugs the decks.
  const mixing = beat?.me.role === "stage" && data?.aux?.id === userId;
  useEffect(() => { if (!mixing) unplug(); }, [mixing, unplug]);
  useEffect(() => unplug, [unplug]);
  return data && { liveId, desk, data, skew, run, add, line };
}

const pill = "rounded-full px-4 py-2.5 text-xs font-bold disabled:opacity-40";
const dark = "grid size-11 shrink-0 place-items-center rounded-full bg-black text-white disabled:opacity-40";

/** How loud the loudest person is right now, read off the glow that's already following them. */
function talking() {
  let most = 0;
  document.querySelectorAll<HTMLElement>(".wc-live-tile").forEach((t) => { most = Math.max(most, Number(t.style.getPropertyValue("--talk")) || 0); });
  return most;
}

/** The bot on the live: its player, what's on, and who picked it. */
export function RadioTile({ radio, mini, onOpen }: { radio: RadioHandle; mini: boolean; onOpen: () => void }) {
  const { data, skew, run } = radio, { song } = data, { radioVolume } = useLivePrefs();
  const [listening, setListening] = useState(true), [note, setNote] = useState<"tap" | "broken" | null>(null);
  const box = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), now = useRef({ data, radioVolume, run });
  now.current = { data, radioVolume, run };
  const id = song?.id, source = song?.source, ref = song?.ref;
  useEffect(() => {
    setNote(null);
    const node = box.current;
    if (!id || !source || !ref || !node || !listening || source === "spotify") return;
    let alive = true, ready = false, going: boolean | null = null, ended = 0, endedFrom = 0, last = -1, stuck = 0, quietUntil = 0, loud = -1;
    const clock = () => { const s = now.current.data.song!; return { startedAt: s.started_at, pausedAt: s.paused_at }; };
    const time = () => Date.now() + skew.current;
    const finished = () => {
      // Everybody's phone says so. Again a little later, in case the message got lost.
      if (!alive || now.current.data.air || Date.now() - ended < 6000 || spotAt(clock(), time()) < 1) return;
      ended = Date.now(); endedFrom = clock().startedAt;
      void liveRpc("wc95_tap", { p_song: id, p_kind: "end" }).catch(() => undefined);
    };
    const level = () => {
      if (!ready || !player.current) return;
      const { data: d, radioVolume: mine } = now.current;
      if (d.duck && talking() > 0.2) quietUntil = Date.now() + 900;
      const next = Math.round((d.volume * mine * (Date.now() < quietUntil ? 0.35 : 1)) / 100);
      if (next !== loud) { loud = next; player.current.volume(next); }
    };
    const follow = async () => {
      const p = player.current, d = now.current.data;
      if (!alive || !ready || !p || d.song?.id !== id) return;
      // Started over by the DJ after it finished here.
      if (ended && endedFrom && endedFrom !== d.song.started_at) { ended = 0; going = null; }
      if (ended) { finished(); return; }
      const at = time();
      if (d.song.paused_at !== null || at < d.song.started_at) { if (going !== false) { going = false; stuck = 0; p.pause(); } return; }
      if (!going) { going = true; p.seek(spotAt(clock(), at)); p.play(); return; }
      const spot = await p.at();
      if (!alive || spot === null) return;
      // Not moving: the phone is waiting for a tap, or they paused it themselves. Leave it alone until it moves again.
      if (spot === last) { if (++stuck === 4) setNote("tap"); return; }
      if (stuck >= 4) setNote(null);
      stuck = 0; last = spot;
      const target = spotAt(clock(), time());
      if (needsJump(spot, target, source === "youtube" ? 2.5 : 1.5)) { p.seek(target); last = -1; }
    };
    const start = (address: string) => {
      if (!alive) return;
      player.current = openPlayer(source, address, node, spotAt(clock(), time()), {
        ready: () => { ready = true; level(); void follow(); }, ended: finished, blocked: () => setNote("tap"),
        failed: () => { setNote("broken"); ended = 1; finished(); },
      });
    };
    if (source === "library") void supabase.storage.from("wc3-music").createSignedUrl(ref, 3600).then((r) => { if (r.data) start(r.data.signedUrl); else if (alive) setNote("broken"); });
    else start(ref);
    const steady = setInterval(() => void follow(), 1000), ears = setInterval(level, 200);
    return () => { alive = false; clearInterval(steady); clearInterval(ears); player.current?.close(); player.current = null; };
  }, [id, source, ref, listening, skew]);

  const paused = song?.paused_at !== null, spinning = !!song && !paused && listening, color = song ? sleeveColor(song.id) : "#ffffff";
  const embed = source === "spotify" && ref ? musicEmbed({ provider: "spotify", url: ref }) : null;
  const video = source === "youtube" && listening;
  return (
    <section aria-label="Radio bot" className={mini ? "shrink-0 overflow-hidden rounded-t-2xl" : "mx-3 mt-3 shrink-0 overflow-hidden rounded-3xl bg-[#ff5fa2] text-black sm:mx-auto sm:w-full sm:max-w-md"}>
      {/* YouTube asks for its video to stay in view, at least 200 by 200, with nothing on top of it. */}
      <div className={`relative bg-neutral-950 ${video ? (mini ? "h-[200px] w-[200px]" : "h-[206px] w-full") : source === "soundcloud" && listening ? (mini ? "h-0" : "h-[120px] w-full") : ""}`}>
        <div ref={box} className="size-full [&>iframe]:size-full" />
      </div>
      {embed && !mini && <iframe title="Spotify" src={embed.src} height={152} allow="encrypted-media; autoplay" className="block w-full border-0 bg-neutral-950" />}
      {!mini && <div className="flex items-center gap-3 px-3 py-2.5">
        {!video && <span aria-hidden data-paused={!spinning} className="wc-vinyl wc-disc grid size-12 shrink-0 place-items-center rounded-full"><span className="size-[38%] rounded-full" style={{ background: color }} /></span>}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5"><span className="truncate font-display text-[15px] font-extrabold">{song ? song.title ?? "Mystery song" : "Radio"}</span><span className="shrink-0 rounded bg-black px-1.5 text-[11px] font-bold text-white">BOT</span></p>
          <p role="status" className="truncate text-xs font-medium">{data.air ? `@${data.air} is playing this to every live` : !song ? "Nothing on. Add a song" : note === "tap" ? "Tap play to hear it" : note === "broken" ? "This one won't play here" : source === "spotify" ? "Tap play on Spotify to listen" : paused ? "Paused" : song.by ? `Picked by @${song.by}` : song.artist}</p>
        </div>
        {song && source !== "spotify" && <button type="button" aria-label={note === "tap" ? "Play the radio" : listening ? "Turn the radio off for me" : "Turn the radio on for me"} aria-pressed={!listening} onClick={() => { if (note === "tap") { setNote(null); player.current?.play(); } else setListening(!listening); }} className={dark}>{note === "tap" ? <Play aria-hidden fill="currentColor" className="size-5" /> : listening ? <Volume2 aria-hidden className="size-5" /> : <VolumeX aria-hidden className="size-5" />}</button>}
        {song && !data.air && (data.runs
          ? <button type="button" aria-label="Skip this song" onClick={() => void run("wc95_do", { p_live: radio.liveId, p_do: "skip", p_song: song.id })} className={dark}><SkipForward aria-hidden className="size-5" /></button>
          : data.vote_skip && <button type="button" aria-pressed={song.my_skip} aria-label="Vote to skip" onClick={() => void run("wc95_tap", { p_song: song.id, p_kind: "skip", p_on: !song.my_skip })} className={`${pill} min-h-11 shrink-0 ${song.my_skip ? "bg-white text-black" : "bg-black text-white"}`}>Skip{song.skips > 0 && ` ${song.skips}`}</button>)}
        {!data.air && <button type="button" onClick={onOpen} className={`${pill} min-h-11 shrink-0 bg-white text-black`}>{data.can_add ? "Add song" : "Songs"}</button>}
      </div>}
    </section>
  );
}

function Pick<T extends string>({ label, value, options, onPick, disabled }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void; disabled?: boolean }) {
  return <div role="group" aria-label={label} className="grid gap-2"><p className="font-bold">{label}</p><div className="grid grid-cols-3 gap-1.5">{options.map(([v, name]) => <button key={v} type="button" aria-pressed={value === v} disabled={disabled} onClick={() => onPick(v)} className={`min-h-11 rounded-xl px-2 text-xs font-bold disabled:opacity-40 ${value === v ? "bg-[#ff5fa2] text-black" : "bg-white/12"}`}>{name}</button>)}</div></div>;
}

/** Sends once the slider rests, so dragging it doesn't ask the server fifty times. */
function Slider({ label, value, onSet }: { label: string; value: number; onSet: (v: number) => void }) {
  const [held, setHeld] = useState<number | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setHeld(null), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const shown = held ?? value;
  return <label className="grid grid-cols-[1fr_auto] gap-x-3 font-bold"><span>{label}</span><span className="tabular-nums">{shown}%</span><input type="range" min={0} max={100} value={shown} onChange={(e) => { const v = Number(e.target.value); setHeld(v); clearTimeout(timer.current); timer.current = setTimeout(() => onSet(v), 250); }} className="col-span-2 h-8 w-full accent-[#ff5fa2]" /></label>;
}

const HINT: Record<RadioSource, string> = {
  youtube: "Plays for everyone at the same spot. The video stays on screen while it plays.", soundcloud: "Plays for everyone at the same spot, straight from SoundCloud.",
  spotify: "It pops up for the live, and each person taps play on their own Spotify.", library: "Songs people uploaded to the app.",
};
const useTracks = (text: string, on: boolean) => useQuery({
  queryKey: ["radio-tracks", text.trim().toLowerCase()], enabled: on, staleTime: 60_000, retry: false,
  queryFn: async () => {
    const words = text.trim().replace(/[%_]/g, "");
    let q = supabase.from("wc3_tracks").select("id,title,artist,storage_path").order("created_at", { ascending: false }).limit(20);
    if (words) q = q.ilike("title", `%${words}%`);
    const r = await q;
    if (r.error) throw new Error("Couldn't load the music.");
    return (r.data ?? []) as Track[];
  },
});

function Songs({ radio, liveId }: { radio: RadioHandle; liveId: string }) {
  const { data, run, add } = radio, { radioVolume } = useLivePrefs();
  const [source, setSource] = useState<RadioSource>("youtube"), [text, setText] = useState("");
  const tracks = useTracks(text, source === "library" && data.can_add);
  const send = useMutation({ mutationFn: (song: { link: string } | { trackId: string }) => add(song), onSuccess: (ok) => { if (ok) { setText(""); toast.success("Added."); } } });
  const field = "min-w-0 flex-1 rounded-xl bg-white/12 px-3 py-2.5 text-base placeholder:text-white/60";
  return <>
    {data.can_add && <>
      <div role="group" aria-label="Where the song is from" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{(Object.keys(HINT) as RadioSource[]).map((s) => <button key={s} type="button" aria-pressed={source === s} onClick={() => { setSource(s); setText(""); }} className={`min-h-11 rounded-xl text-sm font-bold ${source === s ? "bg-[#ff5fa2] text-black" : "bg-white/12"}`}>{SOURCE_NAME[s]}</button>)}</div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (source !== "library" && text.trim()) send.mutate({ link: text.trim() }); }}>
        <input aria-label={source === "library" ? "Search the music library" : "Song link"} maxLength={300} autoCapitalize="none" placeholder={source === "library" ? "Search songs" : `Paste a ${SOURCE_NAME[source]} link`} value={text} onChange={(e) => setText(e.target.value)} className={field} />
        {source !== "library" && <button type="submit" disabled={send.isPending || !text.trim()} className={`${pill} bg-white text-black`}>{send.isPending ? "Adding…" : "Add"}</button>}
      </form>
      <p className="text-white/75">{HINT[source]}</p>
      {source === "library" && <ul className="grid max-h-48 gap-1 overflow-y-auto">{tracks.data?.map((t) => <li key={t.id}><button type="button" disabled={send.isPending} onClick={() => send.mutate({ trackId: t.id })} className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-white/8 px-3 text-left disabled:opacity-40"><span className="min-w-0 flex-1 truncate"><strong>{t.title}</strong>{t.artist && ` ${t.artist}`}</span><Plus aria-hidden className="size-4 shrink-0" /></button></li>)}{tracks.data?.length === 0 && <li className="text-white/75">No songs found.</li>}</ul>}
    </>}
    {!data.can_add && <p className="text-white/75">{data.air ? `@${data.air} is playing to every live right now.` : data.who === "panel" ? "People on the panel are adding songs right now." : "The DJ is picking the songs right now."}</p>}
    <section className="grid gap-2">
      <div className="flex items-baseline justify-between"><h3 className="font-bold">Up next</h3><span className="text-xs text-white/75">Most votes plays first</span></div>
      {!data.queue.length && <p className="text-white/75">No songs waiting.</p>}
      <ul className="grid gap-2">{data.queue.map((q) => <li key={q.id} className="flex items-center gap-3">
        {q.cover ? <img src={q.cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-11 shrink-0 rounded-lg object-cover" /> : <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-lg font-display text-lg font-extrabold text-black" style={{ background: sleeveColor(q.id) }}>{q.title[0]?.toUpperCase()}</span>}
        <span className="min-w-0 flex-1"><span className="block truncate font-bold">{q.title}</span><span className="block truncate text-xs text-white/75">{SOURCE_NAME[q.source]}{q.by && `, added by @${q.by}`}</span></span>
        {data.runs && <button type="button" aria-label={`Play ${q.title} now`} onClick={() => void run("wc95_do", { p_live: liveId, p_do: "play", p_song: q.id })} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12"><Play aria-hidden className="size-4" /></button>}
        {(data.runs || q.mine) && <button type="button" aria-label={`Take ${q.title} off the list`} onClick={() => void run("wc95_drop", { p_song: q.id })} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12"><X aria-hidden className="size-4" /></button>}
        <button type="button" aria-pressed={q.voted} aria-label={`Vote for ${q.title}`} onClick={() => void run("wc95_tap", { p_song: q.id, p_kind: "up", p_on: !q.voted })} className={`flex min-h-11 min-w-14 shrink-0 items-center justify-center gap-1 rounded-full font-bold ${q.voted ? "bg-[#ff5fa2] text-black" : "bg-white/12"}`}><ChevronUp aria-hidden className="size-4" />{q.votes}</button>
      </li>)}</ul>
    </section>
    <label className="grid grid-cols-[1fr_auto] gap-x-3"><span>Radio volume, just for you</span><span className="tabular-nums text-white/75">{radioVolume}%</span><input type="range" min={0} max={100} value={radioVolume} onChange={(e) => setLivePrefs({ radioVolume: Number(e.target.value) })} className="col-span-2 h-8 w-full accent-white" /></label>
    <p className="text-xs text-white/75">iPhones don't let web apps change the volume of YouTube, so use your phone's buttons there.</p>
  </>;
}

function Toggle({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-2 text-left"><span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{note && <span className="block text-xs text-white/70">{note}</span>}</span><span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-[#ff5fa2]" : "bg-white/20"}`}><span className={`absolute top-1 size-5 rounded-full transition-[left] ${on ? "left-6 bg-black" : "left-1 bg-white"}`} /></span></button>;
}

function DjSettings({ radio, liveId, people }: { radio: RadioHandle; liveId: string; people: { id: string; username: string }[] }) {
  const { data, run } = radio, { song } = data;
  const set = (p: Record<string, unknown>) => void run("wc95_set", { p_live: liveId, p }), act = (p_do: string) => void run("wc95_do", { p_live: liveId, p_do, p_song: song?.id ?? null });
  return <>
    {data.runs && <>
      {song && !data.air && <div className="flex items-center gap-2 rounded-2xl bg-[#ff5fa2] p-3 text-black"><p className="min-w-0 flex-1 truncate font-display font-extrabold">{song.title}</p>
        <button type="button" aria-label="Start it over" onClick={() => act("restart")} className={dark}><SkipBack aria-hidden className="size-5" /></button>
        <button type="button" aria-label={song.paused_at === null ? "Pause for everyone" : "Play for everyone"} onClick={() => act(song.paused_at === null ? "pause" : "resume")} className={dark}>{song.paused_at === null ? <Pause aria-hidden className="size-5" /> : <Play aria-hidden className="size-5" />}</button>
        <button type="button" aria-label="Skip" onClick={() => act("skip")} className={dark}><SkipForward aria-hidden className="size-5" /></button>
      </div>}
      <Slider label="Radio volume for the room" value={data.volume} onSet={(volume) => set({ volume })} />
      <Pick<RadioWho> label="Who can add songs" value={data.who} options={[["everyone", "Everyone"], ["panel", "On the panel"], ["dj", "Just the DJ"]]} onPick={(who) => set({ who })} />
      <div>
        <Toggle label="Turn down when people talk" note="Music dips under voices, then comes back" on={data.duck} onChange={(duck) => set({ duck })} />
        <Toggle label="Skip by vote" note="Half the room taps skip and it moves on" on={data.vote_skip} onChange={(vote_skip) => set({ vote_skip })} />
        <Toggle label="Two songs each" note="Nobody can hog the list" on={data.limit !== null} onChange={(on) => set({ limit: on ? 2 : null })} />
        <Toggle label="Hide what's playing" note="For guess the song. YouTube and SoundCloud still show it in their players." on={data.hidden} onChange={(hidden) => set({ hidden })} />
      </div>
      <button type="button" onClick={() => act("off")} className={`${pill} w-fit bg-white/15`}>Turn the radio off</button>
    </>}
    {!data.runs && data.aux && <p className="text-white/75">@{data.aux.username} has the aux right now. You get the radio back when they hand it over or leave.</p>}
    {data.lead && <>
      {data.runs && <section className="grid gap-2"><h3 className="font-bold">DJ</h3>
        <p className="text-white/75">{data.dj ? `@${data.dj.username} can skip, pick songs and set the volume.` : "Let somebody else run the radio with you."}</p>
        <div className="flex flex-wrap gap-2">{data.dj && <button type="button" onClick={() => set({ dj: null })} className={`${pill} bg-white text-black`}>Take DJ back</button>}{people.filter((p) => p.id !== data.dj?.id).map((p) => <button key={p.id} type="button" onClick={() => set({ dj: p.id })} className={`${pill} bg-white/12`}>@{p.username}</button>)}</div>
      </section>}
      <Toggle label="Let the owner's radio play here" note="When the owner plays to every live" on={data.air_ok} onChange={(air_ok) => set({ air_ok })} />
    </>}
  </>;
}

const LIGHTS = [["Gold", "#ffd400"], ["Pink", "#ff5fa2"], ["Ice", "#3ddcff"], ["Acid", "#8dff6e"], ["Violet", "#b79bff"], ["White", "#ffffff"]] as const;

/** The booth belongs to the owner and each co-owner separately: their own decks on their own phone, and their own turn on the aux. */
function Booth({ radio, liveId, userId, onStage, onHorn }: { radio: RadioHandle; liveId: string; userId: string; onStage: boolean; onHorn: () => void }) {
  const { data, run, line, desk } = radio, mine = data.aux?.id === userId;
  const [, redraw] = useState(0), [picking, setPicking] = useState<"a" | "b" | null>(null), [text, setText] = useState("");
  const { decks, loaded, pads, fade } = desk.current, tracks = useTracks(text, !!picking);
  const lives = useQuery({ queryKey: ["lives", userId], queryFn: () => liveRpc("wc70_list") as Promise<LiveList>, staleTime: 10_000, retry: false });
  useEffect(() => { const at = desk.current; at.tell = () => redraw((n) => n + 1); return () => { desk.current.tell = null; }; }, [desk]);
  const change = (next: Partial<Desk>) => { desk.current = { ...desk.current, ...next }; redraw((n) => n + 1); };
  const open = () => { if (!desk.current.decks) { const plug = line(); if (plug) desk.current.decks = new Decks(plug, () => desk.current.tell?.()); } return desk.current.decks; };
  const load = async (side: "a" | "b", t: Track) => {
    const d = open();
    if (!d) { problem(new Error("Go up on the live to use the decks.")); return; }
    const r = await supabase.storage.from("wc3-music").createSignedUrl(t.storage_path, 3600);
    if (r.error) { problem(new Error("Couldn't open that song.")); return; }
    d.load(side, r.data.signedUrl); change({ loaded: { ...desk.current.loaded, [side]: t } }); setPicking(null); setText("");
  };
  const toggle = async (side: "a" | "b") => {
    const d = open();
    if (!d) return;
    // The bot stops when you start, so there's never two songs at once.
    if (!d.playing(side) && data.song && data.song.paused_at === null) void run("wc95_do", { p_live: liveId, p_do: "pause" });
    await d.toggle(side).catch(() => problem(new Error("That song didn't play. Try another one.")));
  };
  const hit = (pad: Pad) => { const next = new Set(pads); if (next.has(pad)) next.delete(pad); else next.add(pad); if (next.has(pad) && pad === "slowed") next.delete("fast"); if (next.has(pad) && pad === "fast") next.delete("slowed"); change({ pads: next }); decks?.set(next); };
  const light = data.light ?? "#ffd400", key = "min-h-14 rounded-2xl text-xs font-bold disabled:opacity-40", others = (lives.data?.lives ?? []).filter((l) => l.id !== liveId);
  return <>
    <div className="flex items-center justify-between gap-3"><p className="text-white/75">{mine ? "You have the aux. Only you run the radio." : data.aux ? `@${data.aux.username} has the aux.` : "Take the aux and nobody else can touch the radio."}</p>
      <button type="button" aria-pressed={mine} disabled={!data.runs} onClick={() => void run("wc95_booth", { p_live: liveId, p_aux: !mine })} className={`${pill} min-h-11 shrink-0 text-black`} style={{ background: mine ? "#ffffff" : light }}>{mine ? "Give it back" : "Take the aux"}</button></div>
    {mine && <>
      {!onStage && <p className="rounded-xl bg-white/12 p-3">Go up on the live to use the decks. They go out with your voice.</p>}
      <div className="grid grid-cols-2 gap-2">{(["a", "b"] as const).map((side) => { const t = loaded[side], on = !!decks?.playing(side), color = side === "a" ? "#8dff6e" : "#ff8a3d"; return (
        <div key={side} className="grid min-w-0 justify-items-center gap-2 rounded-3xl bg-white/8 p-3">
          <button type="button" aria-label={`Pick a song for deck ${side.toUpperCase()}`} disabled={!onStage} onClick={() => setPicking(picking === side ? null : side)} data-paused={!on} className="wc-vinyl wc-disc grid aspect-square w-full max-w-32 place-items-center rounded-full disabled:opacity-40"><span aria-hidden className="grid size-[40%] place-items-center rounded-full font-display text-lg font-extrabold text-black" style={{ background: color }}>{side.toUpperCase()}</span></button>
          <p className="w-full truncate text-center text-xs font-bold">{t?.title ?? "Tap to pick"}</p>
          <button type="button" aria-label={`${on ? "Pause" : "Play"} deck ${side.toUpperCase()}`} disabled={!t} onClick={() => void toggle(side)} className="min-h-11 w-full rounded-xl text-xs font-bold text-black disabled:opacity-40" style={{ background: color }}>{on ? "Pause" : "Play"}</button>
        </div>); })}</div>
      {picking && <div className="grid gap-2 rounded-2xl bg-white/8 p-3"><input aria-label={`Search songs for deck ${picking.toUpperCase()}`} placeholder={`Song for deck ${picking.toUpperCase()}`} value={text} onChange={(e) => setText(e.target.value)} className="rounded-xl bg-white/12 px-3 py-2.5 text-base placeholder:text-white/60" /><ul className="grid max-h-44 gap-1 overflow-y-auto">{tracks.data?.map((t) => <li key={t.id}><button type="button" onClick={() => void load(picking, t)} className="min-h-11 w-full truncate rounded-xl px-3 text-left hover:bg-white/10"><strong>{t.title}</strong>{t.artist && ` ${t.artist}`}</button></li>)}</ul></div>}
      <label className="grid gap-1 text-xs font-bold"><span className="flex justify-between"><span>Deck A</span><span>Crossfade</span><span>Deck B</span></span><input aria-label="Crossfade" type="range" min={0} max={100} value={fade} disabled={!onStage} onChange={(e) => { const v = Number(e.target.value); change({ fade: v }); decks?.fade(v / 100); }} className="h-9 w-full" style={{ accentColor: light }} /></label>
      <div className="grid grid-cols-4 gap-2">
        {PADS.map(([pad, name]) => <button key={pad} type="button" aria-pressed={pads.has(pad)} disabled={!decks} onClick={() => hit(pad)} className={`${key} ${pads.has(pad) ? "text-black" : "bg-white/12"}`} style={pads.has(pad) ? { background: light } : undefined}>{name}</button>)}
        <button type="button" disabled={!decks} onClick={() => decks?.spinBack()} className={`${key} bg-white/12`}>Spin back</button>
        <button type="button" disabled={!onStage} onClick={onHorn} className={`${key} bg-white/12`}>Air horn</button>
        <button type="button" disabled={!decks} onClick={() => decks?.drop()} className={`${key} bg-white/12`}>Drop</button>
      </div>
      <p className="text-xs text-white/75">You can close this and your mix keeps playing. On a phone, keep the app open.</p>
      <div className="grid gap-2"><h3 className="font-bold">Room lights</h3><div className="flex flex-wrap gap-2">{LIGHTS.map(([name, color]) => <button key={name} type="button" aria-label={`${name} lights`} aria-pressed={data.light === color} onClick={() => void run("wc95_set", { p_live: liveId, p: { light: data.light === color ? null : color } })} className={`size-11 rounded-full border-4 border-neutral-900 ${data.light === color ? "ring-2 ring-white" : ""}`} style={{ background: color }} />)}</div></div>
      <Toggle label="Play to every live" note="The bot's songs, not the decks. Hosts can keep it out." on={data.on_air} onChange={(on) => void run("wc95_booth", { p_live: liveId, p_aux: null, p_air: on })} />
    </>}
    {others.length > 0 && <section className="grid gap-2"><h3 className="font-bold">Other lives on now</h3>{others.map((l) => <Link key={l.id} to="/live/$id" params={{ id: l.id }} className="flex min-h-11 items-center gap-2 rounded-xl bg-white/8 px-3"><span className="min-w-0 flex-1 truncate">{l.title}</span><span className="text-xs text-white/75">@{l.username}</span></Link>)}</section>}
  </>;
}

/** The radio's own sheet: songs for everyone, settings for the host and DJ, and the booth for the people who run the app. */
export function RadioPanel({ radio, state, liveId, userId, onHorn }: { radio: RadioHandle; state: LiveState; liveId: string; userId: string; onHorn: () => void }) {
  const { data, run } = radio;
  const [tab, setTab] = useState<"songs" | "dj" | "booth">("songs");
  const tabs: [typeof tab, string, boolean][] = [["songs", "Songs", true], ["dj", "DJ settings", data.runs || data.lead], ["booth", "The booth", data.booth]];
  const shown = tabs.filter(([, , on]) => on), at = shown.some(([id]) => id === tab) ? tab : "songs";
  const seen = new Map([...state.stage.map((p) => ({ id: p.user_id, username: p.username })), ...(state.people ?? []).map((p) => ({ id: p.user_id, username: p.username }))].filter((p) => p.id !== userId && p.id !== state.host.id).map((p) => [p.id, p]));
  const off: ReactNode = <><p className="text-white/75">{data.runs ? "Turn on the radio bot and everyone can add songs from YouTube, SoundCloud, Spotify or the app." : "The radio is off."}</p>{data.runs && <button type="button" onClick={() => void run("wc95_do", { p_live: liveId, p_do: "on" })} className={`${pill} min-h-12 w-fit bg-[#ff5fa2] text-black`}>Turn on the radio</button>}</>;
  return <>
    <h2 className="font-display text-xl font-extrabold">Radio</h2>
    {shown.length > 1 && <div role="tablist" aria-label="Radio" className="flex gap-1">{shown.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={at === id} onClick={() => setTab(id)} className={`min-h-11 flex-1 rounded-xl px-2 font-bold ${at === id ? "bg-white text-black" : "bg-white/10"}`}>{name}</button>)}</div>}
    {at === "booth" ? <Booth radio={radio} liveId={liveId} userId={userId} onStage={state.me.role === "stage"} onHorn={onHorn} /> : !data.on ? off : at === "dj" ? <DjSettings radio={radio} liveId={liveId} people={[...seen.values()]} /> : <Songs radio={radio} liveId={liveId} />}
  </>;
}
