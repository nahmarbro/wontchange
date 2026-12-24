import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import { toast } from "sonner";
import { ProfileAvatar } from "@/components/ProfileBits";
import { liveAvatar, liveRpc } from "@/components/useLiveRoom";
import { useTracks } from "@/components/useTracks";
import { supabase } from "@/integrations/supabase/client";
import type { LivePerson, LiveState } from "@/lib/live";
import { clock, GAME_INFO, secondsLeft, wonBy, type Board, type PartyGame, type PartyState } from "@/lib/live-party";
import { useLivePrefs } from "@/lib/live-prefs";
import { askHotSeat } from "@/lib/party.functions";
import { openPlayer, type Player as SongPlayer } from "@/lib/radio-players";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
export type PartyHandle = { liveId: string; data: PartyState; skew: RefObject<number>; act(what: string, value?: string | null): void; start(kind: PartyGame["kind"], a?: string, b?: string): void; ask(body: string): Promise<boolean>; hypeOn(on: boolean): void; tap(): void };

/** The games, checked along with the live: every few seconds, when somebody does something, and the moment a round's time is up. */
export function useParty(liveId: string, beat: LiveState | null, nudge: () => void): PartyHandle | null {
  const [data, setData] = useState<PartyState | null>(null);
  const skew = useRef(0), best = useRef(Infinity), turns = useRef(0), busy = useRef(false), again = useRef(false), on = useRef(false), taps = useRef(0), soon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    do {
      again.current = false;
      const sent = Date.now(), brought = taps.current;
      taps.current = 0;
      try {
        const got = (await liveRpc("wc96_see", { p_live: liveId, p_taps: brought })) as PartyState | null, trip = Date.now() - sent;
        if (got && trip <= best.current) { best.current = trip; skew.current = got.now + trip / 2 - Date.now(); }
        on.current = !!got && (!!got.game || !!got.hype); setData(got);
      } catch { taps.current += brought; /* The live goes on without games. */ }
    } while (again.current);
    busy.current = false;
  }, [liveId]);
  useEffect(() => { if (beat && (turns.current++ % 4 === 0 || on.current)) void load(); }, [beat, load]);
  const ends = data?.game?.ends;
  useEffect(() => { if (!ends) return; const t = setTimeout(() => void load(), Math.max(0, ends - Date.now() - skew.current) + 250); return () => clearTimeout(t); }, [ends, load]);
  useEffect(() => () => clearTimeout(soon.current), []);
  const done = useCallback((work: Promise<unknown>) => work.then(async () => { await load(); nudge(); return true; }, (e: unknown) => { problem(e); return false; }), [load, nudge]);
  return data && {
    liveId, data, skew,
    act: (what, value = null) => void done(liveRpc("wc96_act", { p_live: liveId, p_do: what, p_value: value })),
    start: (kind, a, b) => void done(liveRpc("wc96_start", { p_live: liveId, p_kind: kind, p_a: a ?? null, p_b: b ?? null })),
    ask: (body) => done(askHotSeat({ data: { liveId, body } })),
    hypeOn: (yes) => void done(liveRpc("wc96_hype_on", { p_live: liveId, p_on: yes })),
    // Taps show at once and are sent together about once a second.
    tap: () => {
      taps.current += 1;
      setData((d) => (d?.hype ? { ...d, hype: { ...d.hype, level: Math.min(99, d.hype.level + 1) } } : d));
      soon.current ??= setTimeout(() => { soon.current = undefined; void load(); }, 1000);
    },
  };
}

/** One clip from the music library, at the same spot for everybody. */
function Clip({ file, began, skew }: { file: string; began: number; skew: RefObject<number> }) {
  const { radioVolume } = useLivePrefs(), [blocked, setBlocked] = useState(false), player = useRef<SongPlayer | null>(null), box = useRef<HTMLSpanElement>(null), loud = useRef(radioVolume);
  loud.current = radioVolume;
  useEffect(() => { player.current?.volume(radioVolume * 0.8); }, [radioVolume]);
  useEffect(() => {
    let alive = true, from = 15;
    const into = () => from + Math.max(0, Date.now() + skew.current - began) / 1000;
    void supabase.storage.from("wc3-music").createSignedUrl(file, 600).then((r) => {
      if (!alive || !r.data || !box.current) return;
      const p: SongPlayer = openPlayer("library", r.data.signedUrl, box.current, 0, {
        ready: () => { p.volume(loud.current * 0.8); p.seek(into()); p.play(); },
        // A short song: play it from the top instead.
        ended: () => { if (from) { from = 0; p.seek(into()); p.play(); } },
        blocked: () => setBlocked(true), failed: () => undefined,
      });
      player.current = p;
    });
    return () => { alive = false; player.current?.close(); player.current = null; };
  }, [file, began, skew]);
  return <span ref={box}>{blocked && <button type="button" onClick={() => { player.current?.play(); setBlocked(false); }} className="min-h-11 rounded-full bg-white px-5 text-sm font-bold text-black">Tap for sound</button>}</span>;
}

function Left({ ends, skew }: { ends: number; skew: RefObject<number> }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, []);
  return <span role="timer" className="shrink-0 rounded-full bg-black px-3 py-1 text-sm font-bold tabular-nums text-white">{clock(secondsLeft(ends, Date.now() + skew.current))}</span>;
}

const block = "min-h-12 rounded-2xl px-3 text-sm font-bold disabled:opacity-60", dark = `${block} bg-black text-white`;
const picked = (on: boolean) => (on ? `${block} bg-white text-black ring-2 ring-black` : dark);

function Imposter({ g, userId, act }: { g: Extract<PartyGame, { kind: "imposter" }>; userId: string; act: PartyHandle["act"] }) {
  const [hidden, setHidden] = useState(false);
  if (g.phase === "result") return <><p className="font-display text-2xl font-extrabold leading-tight">{g.caught ? `You caught @${g.imposter?.username}` : `@${g.imposter?.username} got away with it`}</p><p className="font-medium">The word was {g.word}.</p></>;
  return <>
    {g.card && <button type="button" onClick={() => setHidden(!hidden)} className="grid min-h-24 place-content-center gap-1 rounded-2xl bg-black px-3 py-4 text-center text-white">
      <span className="text-xs">{hidden ? "Tap to see your card" : "imposter" in g.card ? "You didn't get the word" : "Your secret word"}</span>
      <span className="font-display text-2xl font-extrabold leading-none">{hidden ? "Hidden" : "imposter" in g.card ? "You're the imposter" : g.card.word}</span>
    </button>}
    <p className="font-medium">{g.phase === "vote" ? (g.playing ? "Who's faking?" : "They're voting on who's faking.") : g.card && "imposter" in g.card ? "Act like you know it. Listen to what everyone says." : g.playing ? "Take turns describing it without giving it away." : "One person up there never got the word."}</p>
    {g.phase === "vote" && g.playing && <div className="grid grid-cols-2 gap-2">{g.players.filter((p) => p.id !== userId).map((p) => <button key={p.id} type="button" aria-pressed={g.mine === p.id} onClick={() => act("vote", p.id)} className={`${picked(g.mine === p.id)} truncate`}>@{p.username}</button>)}</div>}
    {g.phase === "vote" && <p className="text-xs font-medium">{g.voted} of {g.players.length} voted</p>}
  </>;
}

function HotSeat({ g, userId, party }: { g: Extract<PartyGame, { kind: "hotseat" }>; userId: string; party: PartyHandle }) {
  const [text, setText] = useState(""), mine = g.seat.id === userId;
  const send = useMutation({ mutationFn: () => party.ask(text.trim()), onSuccess: (ok) => { if (ok) setText(""); } });
  if (g.phase === "result") return null;
  return <>
    <p className="font-display text-xl font-extrabold leading-tight">{mine ? "You're in the hot seat" : `@${g.seat.username} is up`}</p>
    <div className="grid gap-1 rounded-2xl bg-black p-4 text-white"><p className="text-xs text-white/80">{g.ask ? `@${g.ask.by} asks` : "Waiting for a question"}</p><p className="break-words font-display text-lg font-extrabold leading-tight">{g.ask?.body ?? (mine ? "Chat is thinking of one" : "Send one below")}</p></div>
    {g.ask && (mine ? <div className="flex items-center justify-between gap-2"><p className="text-sm font-bold">{g.real} real, {g.cap} capping</p><button type="button" onClick={() => party.act("next")} className={dark}>Next question</button></div>
      : <div className="grid grid-cols-2 gap-2"><button type="button" aria-pressed={g.mine === "real"} onClick={() => party.act("real")} className={picked(g.mine === "real")}>Real answer {g.real || ""}</button><button type="button" aria-pressed={g.mine === "cap"} onClick={() => party.act("cap")} className={picked(g.mine === "cap")}>Capping {g.cap || ""}</button></div>)}
    {!mine && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }}><input aria-label={`Ask @${g.seat.username} something`} maxLength={140} placeholder={`Ask @${g.seat.username} something`} value={text} onChange={(e) => setText(e.target.value)} className="h-12 min-w-0 flex-1 rounded-full bg-white px-4 text-base text-black placeholder:text-black/65" /><button type="submit" disabled={send.isPending || !text.trim()} className={`${dark} rounded-full px-5`}>{send.isPending ? "…" : "Ask"}</button></form>}
    {g.waiting > 0 && <p className="text-xs font-medium">{g.waiting} {g.waiting === 1 ? "question" : "questions"} waiting</p>}
  </>;
}

function Guess({ g, party }: { g: Extract<PartyGame, { kind: "guess" }>; party: PartyHandle }) {
  return <>
    {g.file && <Clip key={g.round} file={g.file} began={g.began} skew={party.skew} />}
    {g.phase === "play" && <div className="grid grid-cols-2 gap-2">{g.names.map((n) => <button key={n} type="button" aria-pressed={g.mine === n} disabled={!!g.mine} onClick={() => party.act("guess", n)} className={`${picked(g.mine === n)} break-words`}>{n}</button>)}</div>}
    {g.phase === "play" && g.mine && <p className="font-medium">Not that one. Wait for the next song.</p>}
    {g.phase === "reveal" && <><p className="font-display text-2xl font-extrabold leading-tight">{g.answer}</p><p className="font-medium">{g.got ? `@${g.got.username} got it first` : "Nobody got it"}</p></>}
    {g.scores.length > 0 && <p className="text-sm font-bold">{g.scores.slice(0, 4).map((s) => `@${s.username} ${s.n}`).join(", ")}</p>}
  </>;
}

function Aux({ g, userId, party }: { g: Extract<PartyGame, { kind: "aux" }>; userId: string; party: PartyHandle }) {
  const [text, setText] = useState(""), at = g.players.findIndex((p) => p.id === userId), choosing = g.phase === "pick" && at >= 0 && !g.picked[at as 0 | 1], tracks = useTracks(text, choosing);
  const [a, b] = g.players;
  return <>
    <p className="font-display text-xl font-extrabold leading-tight">@{a?.username} vs. @{b?.username}</p>
    {g.file && <Clip key={g.phase} file={g.file} began={g.began} skew={party.skew} />}
    {choosing && <><input aria-label="Search songs" placeholder="Pick your song" value={text} onChange={(e) => setText(e.target.value)} className="h-12 rounded-full bg-white px-4 text-base text-black placeholder:text-black/65" /><ul className="grid max-h-40 gap-1 overflow-y-auto">{tracks.data?.map((t) => <li key={t.id}><button type="button" onClick={() => party.act("pick", t.id)} className={`${dark} w-full truncate text-left`}>{t.title}{t.artist && ` by ${t.artist}`}</button></li>)}</ul></>}
    {g.phase === "pick" && !choosing && <p className="font-medium">{at >= 0 ? "You're in. Waiting for the other song." : "They're picking their songs."}</p>}
    {(g.phase === "a" || g.phase === "b") && <p className="font-medium">@{(g.phase === "a" ? a : b)?.username} put on <strong>{g.song}</strong></p>}
    {g.phase === "vote" && (at >= 0 ? <p className="font-medium">The room is voting.</p> : <div className="grid grid-cols-2 gap-2">{(["a", "b"] as const).map((s, i) => <button key={s} type="button" aria-pressed={g.mine === s} onClick={() => party.act("vote", s)} className={`${picked(g.mine === s)} truncate`}>@{g.players[i]?.username}</button>)}</div>)}
    {g.phase === "result" && g.votes && <p className="font-bold">{g.votes[0]} to {g.votes[1]}</p>}
  </>;
}

/** The game that's on, for everybody in the live. */
export function GameCard({ party, userId, tight = false }: { party: PartyHandle; userId: string; /** The radio's video is on too, so leave room for people. */ tight?: boolean }) {
  const g = party.data.game;
  if (!g) return null;
  const info = GAME_INFO[g.kind];
  return (
    <section aria-label={info.name} className={`relative z-10 mx-3 mt-3 grid shrink-0 gap-3 overflow-y-auto rounded-3xl p-4 text-sm sm:mx-auto sm:w-full sm:max-w-md ${tight ? "max-h-[32dvh] sm:max-h-[46dvh]" : "max-h-[42dvh]"}`} style={{ background: info.color, color: info.text }}>
      <header className="flex items-center justify-between gap-3"><h2 className="font-display text-xl font-extrabold leading-none">{info.name}</h2><span className="flex items-center gap-2">{g.rounds > 1 && g.phase !== "result" && <span className="text-xs font-bold">{g.round} of {g.rounds}</span>}{g.phase !== "result" && <Left ends={g.ends} skew={party.skew} />}</span></header>
      {g.kind === "imposter" ? <Imposter key={g.id} g={g} userId={userId} act={party.act} /> : g.kind === "hotseat" ? <HotSeat g={g} userId={userId} party={party} /> : g.kind === "guess" ? <Guess g={g} party={party} /> : <Aux g={g} userId={userId} party={party} />}
      {g.phase === "result" && <p role="status" className="font-display text-lg font-extrabold leading-tight">{wonBy(g.winners)}</p>}
      {party.data.lead && <div className="flex gap-4 text-xs font-bold"><button type="button" onClick={() => party.act("next", `${g.phase}${g.round}`)} className="min-h-9 underline">{g.phase === "result" ? "Close" : "Move it along"}</button>{g.phase !== "result" && <button type="button" onClick={() => party.act("stop")} className="min-h-9 underline">Stop the game</button>}</div>}
    </section>
  );
}

const CONFETTI = Array.from({ length: 28 }, (_, i) => ({ left: `${(i * 37) % 100}%`, delay: `${(i * 83) % 600}ms`, color: ["#ffd400", "#ff5fa2", "#3ddcff", "#8dff6e", "#b79bff"][i % 5]! }));
/** Everybody taps to fill it. When it's full, it goes off on every screen. */
export function HypeMeter({ party }: { party: PartyHandle }) {
  const { hype } = party.data, burst = hype?.burst ?? null, seen = useRef(burst);
  const [going, setGoing] = useState(false);
  useEffect(() => {
    if (!burst || seen.current === burst) return;
    seen.current = burst;
    if (Date.now() + party.skew.current - burst > 8000) return;
    setGoing(true);
    const t = setTimeout(() => setGoing(false), 2600);
    return () => { clearTimeout(t); setGoing(false); };
  }, [burst, party.skew]);
  if (!hype) return null;
  return <>
    <button type="button" aria-label={`Tap for hype. ${hype.level}% full`} onClick={party.tap} className="relative z-10 mx-3 mt-3 flex h-11 shrink-0 items-center justify-between overflow-hidden rounded-2xl bg-white/12 px-3 text-sm font-bold active:scale-[0.99] sm:mx-auto sm:w-full sm:max-w-md">
      <span aria-hidden className="absolute inset-y-0 left-0 bg-[#ffd400] transition-[width] duration-300" style={{ width: `${hype.level}%` }} />
      <span className="relative rounded-full bg-black px-3 py-1">Tap for hype</span><span className="relative rounded-full bg-black px-3 py-1 tabular-nums">{hype.level}%</span>
    </button>
    {going && <div role="status" aria-label="Max hype" className="pointer-events-none absolute inset-0 z-20 grid place-items-center overflow-hidden">{CONFETTI.map((c, i) => <span key={i} aria-hidden className="wc-hype-bit absolute top-0 size-3 rounded-sm" style={{ left: c.left, background: c.color, animationDelay: c.delay }} />)}<p className="wc-hype-word font-display text-6xl font-extrabold text-[#ffd400]">HYPE</p></div>}
  </>;
}

export function StreakTag({ n }: { n: number | undefined }) {
  return n && n > 1 ? <span aria-label={`${n} wins in a row`} className="inline-flex shrink-0 items-center gap-0.5 text-[#ffd400]"><Flame aria-hidden className="size-3" fill="currentColor" />{n}</span> : null;
}

/** Starts a game. Sits at the top of the Play sheet for the host. */
export function StartGames({ party, stage, close, onBoard }: { party: PartyHandle; stage: LivePerson[]; close: () => void; onBoard: () => void }) {
  const [two, setTwo] = useState<string[] | null>(null), { lead, game, hype } = party.data, busy = !!game && game.phase !== "result";
  const go = (kind: PartyGame["kind"], a?: string, b?: string) => { party.start(kind, a, b); close(); };
  const need = { imposter: 3, hotseat: 2, guess: 1, aux: 2 } as const;
  return <>
    {lead && <div className="grid grid-cols-2 gap-2">{(Object.keys(GAME_INFO) as PartyGame["kind"][]).map((k) => <button key={k} type="button" disabled={busy || stage.length < need[k]} aria-expanded={k === "aux" ? !!two : undefined} onClick={() => (k === "aux" ? setTwo(two ? null : []) : go(k))} className="flex min-h-28 flex-col justify-between rounded-2xl p-3 text-left disabled:opacity-40" style={{ background: GAME_INFO[k].color, color: GAME_INFO[k].text }}><strong className="font-display text-base font-extrabold leading-tight">{GAME_INFO[k].name}</strong><span className="text-xs font-medium">{stage.length < need[k] ? `Needs ${need[k]} people up on the live` : GAME_INFO[k].note}</span></button>)}</div>}
    {two && <div className="grid gap-2 rounded-2xl bg-white/8 p-3"><p className="font-bold">Pick two people</p><div className="flex flex-wrap gap-2">{stage.map((p) => <button key={p.user_id} type="button" aria-pressed={two.includes(p.user_id)} onClick={() => setTwo(two.includes(p.user_id) ? two.filter((x) => x !== p.user_id) : [...two, p.user_id].slice(-2))} className={`min-h-11 rounded-full px-4 text-xs font-bold ${two.includes(p.user_id) ? "bg-[#b79bff] text-black" : "bg-white/12"}`}>@{p.username}</button>)}</div><button type="button" disabled={two.length !== 2} onClick={() => go("aux", two[0], two[1])} className="min-h-11 w-fit rounded-full bg-white px-5 text-xs font-bold text-black disabled:opacity-40">Start the battle</button></div>}
    <div className="flex flex-wrap gap-2">
      {lead && <button type="button" aria-pressed={!!hype} onClick={() => { party.hypeOn(!hype); if (!hype) close(); }} className="min-h-11 rounded-full bg-[#ffd400] px-5 text-xs font-bold text-black">{hype ? "Turn off the hype meter" : "Turn on the hype meter"}</button>}
      <button type="button" onClick={onBoard} className="min-h-11 rounded-full bg-white/15 px-5 text-xs font-bold">Win streaks</button>
    </div>
  </>;
}

/** This week's wins. On the live page, and inside lives. */
export function Streaks({ userId }: { userId: string }) {
  const board = useQuery({ queryKey: ["win-streaks", userId], queryFn: () => liveRpc("wc96_board") as Promise<Board | null>, staleTime: 15_000, retry: false }).data;
  if (!board?.top) return null;
  const week = board.me?.week ?? 0;
  return (
    <section aria-label="Win streaks" className="grid gap-4 rounded-3xl bg-[#ffd400] p-5 text-sm text-black">
      <div className="flex items-baseline justify-between gap-3"><h2 className="font-display text-2xl font-extrabold leading-none">Win streaks</h2><span className="shrink-0 text-xs font-bold">Resets Monday</span></div>
      {board.hot && <div className="flex items-center gap-4 rounded-2xl bg-black p-4 text-white"><span className="font-display text-6xl font-extrabold leading-none text-[#ffd400]">{board.hot.streak}</span><p><strong className="block text-base">@{board.hot.username}</strong>Wins in a row. Beat them in a live to end it.</p></div>}
      {board.top.length ? <ol>{board.top.map((p, i) => <li key={p.id} className="flex min-h-14 items-center gap-3 border-t-2 border-black"><span className="w-6 font-display text-lg font-extrabold">{i + 1}</span><ProfileAvatar src={liveAvatar(p.avatar_url)} name={p.username} className="size-9 text-xs" /><span className="min-w-0 flex-1 truncate font-bold">@{p.username}</span><span className="shrink-0 font-bold">{p.wins} {p.wins === 1 ? "win" : "wins"}</span></li>)}</ol> : <p className="font-medium">Nobody has won a game this week. Play one in a live.</p>}
      <div className="grid gap-2 rounded-2xl bg-white p-4"><p className="font-bold">{board.me?.chrome ? "You unlocked the chrome picture frame" : `${Math.max(0, 5 - week)} more ${5 - week === 1 ? "win" : "wins"} this week unlocks a chrome picture frame`}</p>{!board.me?.chrome && <div aria-hidden className="h-3 overflow-hidden rounded-full bg-black/15"><div className="h-full bg-black" style={{ width: `${Math.min(100, week * 20)}%` }} /></div>}</div>
    </section>
  );
}
