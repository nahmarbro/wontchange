import { canPhoneShare } from "@/lib/native";
import { blocksChanged } from "@/lib/blocks";
import { NotATabError } from "@/lib/screen-share";
import { circleFirst, circleQuery, circleSet } from "@/lib/circle";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, Pin, Radio, X } from "lucide-react";
import { toast } from "sonner";
import { BackgroundSettings } from "@/components/BackgroundSettings";
import { LiveRoomView, type LiveActions } from "@/components/LiveRoomView";
import { Plans } from "@/components/Plans";
import { Streaks, useParty } from "@/components/Party";
import { useRadio } from "@/components/Radio";
import { ProfileAvatar } from "@/components/ProfileBits";
import { smallButton } from "@/components/ProfileMinds";
import { backCamera, cameraOff, canShareScreen, liveAvatar, liveRpc, openLiveCamera, useLiveRoom } from "@/components/useLiveRoom";
import { supabase } from "@/integrations/supabase/client";
import { checkLivePicture, endLive, liveReady, reportLive, sayInLive, startLive, startVote, takeOffLive } from "@/lib/live.functions";
import { BackgroundError, redress } from "@/lib/background";
import { useLivePrefs } from "@/lib/live-prefs";
import { leaveLive, reopenLive, setHosting, useLiveDock } from "@/lib/live-dock";
import type { LiveFound, LiveList, LiveStaffState } from "@/lib/live";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
const livesQuery = (userId: string) => ({ queryKey: ["lives", userId], queryFn: () => liveRpc("wc70_list") as Promise<LiveList>, staleTime: 10_000, refetchInterval: 30_000, retry: false }) as const;

// Your camera from the "go live" screen, handed to the room so it doesn't switch off and on again.
let handoff: { id: string; stream: MediaStream } | null = null;

/** Every live you can join. A row you can swipe on the feed, and a full grid on the live page. */
export function LivePanel({ userId, grid = false }: { userId: string; grid?: boolean }) {
  const qc = useQueryClient();
  const lives = useQuery(livesQuery(userId));
  const circle = useQuery(circleQuery(userId)).data;
  const pin = useMutation({ mutationFn: (v: { id: string; on: boolean }) => liveRpc("wc70_pin_live", { p_live: v.id, p_on: v.on }), onSuccess: () => void qc.invalidateQueries({ queryKey: ["lives", userId] }), onError: problem });
  // The feed should never depend on this loading.
  if (!lives.data || (!lives.data.on && !lives.data.lives.length)) return null;
  const { lives: all, on, can_pin } = lives.data;
  // Pinned stays on top, then your Circle, then everybody else.
  const list = [...all.filter((l) => l.pinned), ...circleFirst(all.filter((l) => !l.pinned), circleSet(circle, "username"), (l) => l.username)];
  const size = grid ? "min-h-32" : "h-28 w-56 shrink-0 snap-start";
  return (
    <section aria-label="Live now" className={grid ? "" : "mt-6"}>
      <h2 className="flex items-center gap-3 font-display text-base font-bold tracking-wider after:h-px after:flex-1 after:bg-border">{list.length > 0 && <span aria-hidden className="wc-live-ring size-2.5 rounded-full" />}LIVE NOW{list.length > 0 && <span className="font-sans text-sm font-medium tracking-normal text-muted-foreground">{list.length}</span>}</h2>
      <div className={grid ? "mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "wc-feed-row -mx-4 mt-3 flex snap-x gap-2.5 overflow-x-auto px-4 [scroll-padding-inline:1rem] sm:mx-0 sm:px-0"}>
        {!grid && on && <Link to="/live" className={`grid place-content-center justify-items-center gap-1.5 rounded-2xl border border-dashed border-border bg-card text-sm font-bold transition-colors hover:border-foreground ${list.length ? "h-28 w-24 shrink-0 snap-start" : "h-16 w-full grid-flow-col items-center gap-3"}`}><Radio aria-hidden className="size-6" />Go live</Link>}
        {grid && !list.length && <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground sm:col-span-2 lg:col-span-3">Nobody's live right now. Start one and your friends will see it here.</p>}
        {list.map((l) => (
          <article key={l.id} className={`relative isolate overflow-hidden rounded-2xl border bg-neutral-900 text-white ${l.pinned ? "border-white/60" : "border-border"} ${size}`}>
            {l.avatar_url && <img src={liveAvatar(l.avatar_url) ?? undefined} alt="" className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-50 blur-2xl" />}
            <Link to="/live/$id" params={{ id: l.id }} aria-label={`@${l.username} is live: ${l.title}`} className="flex size-full items-end gap-2.5 bg-gradient-to-t from-black/85 via-black/20 to-black/40 p-3">
              <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 text-[11px] font-bold"><span className="rounded-full bg-[#e5173f] px-2 py-0.5">{l.reports ? "REPORTED" : "LIVE"}</span><span className="flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5"><Eye aria-label="Watching" className="size-3" />{l.watching}</span></span>
              <span className="wc-live-ring shrink-0 rounded-full p-[2px]"><ProfileAvatar src={liveAvatar(l.avatar_url)} name={l.username} className="size-10 border-2 border-black text-sm" /></span>
              <span className="min-w-0"><span className="block truncate text-sm font-bold">{l.title}</span>
              <span className="block truncate text-xs text-white/80">@{l.username}, {l.movie ? "movie night" : l.voice ? "voice only" : l.is_public ? "public" : "friends"}</span></span>
            </Link>
            {can_pin && l.mine ? <button type="button" aria-pressed={!!l.pinned} disabled={pin.isPending} onClick={() => pin.mutate({ id: l.id, on: !l.pinned })} className={`absolute right-2 top-2 flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${l.pinned ? "bg-white text-black" : "bg-black/60"}`}><Pin aria-hidden className="size-3.5" />{l.pinned ? "Pinned" : "Pin to top"}</button>
              : l.pinned && <span className="absolute right-3 top-3 rounded-full bg-black/55 p-1.5"><Pin aria-label="Pinned" className="size-3.5" /></span>}
          </article>
        ))}
      </div>
    </section>
  );
}

const choice = "rounded-xl border p-3 text-left text-sm disabled:opacity-50";

export function GoLive({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const dock = useLiveDock();
  const lives = useQuery(livesQuery(userId));
  const ready = useQuery({ queryKey: ["live-ready"], queryFn: () => liveReady(), staleTime: 60_000, retry: false });
  const [title, setTitle] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [movie, setMovie] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const { mirror, background, camera: cameraId } = useLivePrefs();
  const preview = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (preview.current) preview.current.srcObject = stream; }, [stream]);
  useEffect(() => () => { if (stream && handoff?.stream !== stream) stream.getTracks().forEach((t) => t.stop()); }, [stream]);
  const camera = useMutation({ mutationFn: () => openLiveCamera(false), onSuccess: setStream, onError: problem });
  // A new camera, or a background switched on or off, needs the preview opened again.
  const open1 = camera.mutate;
  const shown = useRef(stream); shown.current = stream;
  const was = useRef({ background, cameraId }), turn = useRef(0);
  useEffect(() => {
    const before = was.current; was.current = { background, cameraId };
    if (camOff || (before.background === background && before.cameraId === cameraId)) return;
    const now = shown.current, video = now?.getVideoTracks()[0];
    // Picking a background opens the camera, so you see it.
    if (!now || !video || before.cameraId !== cameraId) { if (now || background !== "off") open1(); return; }
    if ((before.background === "off") === (background === "off")) return;
    const mine = ++turn.current;
    redress(video).then((track) => { if (mine === turn.current && shown.current === now) setStream(new MediaStream([...now.getAudioTracks().map((t) => t.clone()), track])); else track.stop(); },
      // Never leave your real room up when you asked for it to be hidden.
      (e: unknown) => { if (mine === turn.current) setStream(null); problem(e); });
  }, [background, cameraId, camOff, open1]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = useMutation({
    mutationFn: async () => {
      const media = stream ?? await openLiveCamera(false, camOff);
      const start = (voice: boolean) => startLive({ data: { title: title.trim(), isPublic, voice, agreed: true } });
      try {
        // Once the day's picture checks run out, public lives can still go on, just without any cameras.
        const live = await start(false).catch((e: unknown) => { if (camOff && e instanceof Error && e.message.startsWith("Public video is done")) return start(true); throw e; });
        // The live still goes on if only the curtains didn't work. They can be turned on inside too.
        if (movie) await liveRpc("wc71_movie_night", { p_live: live.id, p_on: true }).catch(problem);
        return { media, id: live.id };
      } catch (e) { if (!stream) media.getTracks().forEach((t) => t.stop()); throw e; }
    },
    onSuccess: ({ id, media }) => { handoff = { id, stream: media }; void navigate({ to: "/live/$id", params: { id } }); },
    onError: problem,
  });
  const pick = (off: boolean) => { if (off !== camOff) { setStream(null); setCamOff(off); } };
  const list = lives.data;
  const open = !!list?.on && !!ready.data?.ready;
  return (
    <div className="grid grid-cols-1 gap-8">
      {dock.hosting && dock.id && <Link to="/live/$id" params={{ id: dock.id }} className="flex items-center gap-3 rounded-xl bg-[#e5173f] p-4 text-sm font-bold text-white"><Radio aria-hidden className="size-5" />You're live right now. Go back to it</Link>}
      {(lives.isError || (list && ready.data && !open)) && <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm">{lives.isError ? "Lives aren't available right now." : list && !list.on ? "Lives are paused right now." : "Live isn't set up yet."}</p>}
      {open && !dock.hosting && (
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); if (title.trim() && agreed) go.mutate(); }}>
          {!camOff && <div className="relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-2xl border border-border bg-card">
            <video ref={preview} autoPlay playsInline muted className={`size-full object-cover ${mirror ? "-scale-x-100" : ""}`} />
            {!stream && <button type="button" disabled={camera.isPending} onClick={() => camera.mutate()} className="absolute inset-0 text-sm font-bold">{camera.isPending ? (background === "off" ? "Starting…" : "Getting your background ready…") : "Check your camera"}</button>}
          </div>}
          {!camOff && <details className="rounded-xl border border-border bg-card px-4"><summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">Blur or change your background</summary><div className="pb-4"><BackgroundSettings /></div></details>}
          <input aria-label="Live title" maxLength={60} placeholder="What's this live about?" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-md border border-border bg-background p-3 text-base" />
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Camera or mic">
            <button type="button" aria-pressed={!camOff} onClick={() => pick(false)} className={`${choice} ${!camOff ? "border-primary" : "border-border"}`}><strong>Camera on</strong></button>
            <button type="button" aria-pressed={camOff} onClick={() => pick(true)} className={`${choice} ${camOff ? "border-primary" : "border-border"}`}><strong>Just my mic</strong><span className="mt-1 block text-xs text-muted-foreground">Turn your camera on any time</span></button>
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Who can watch">
            <button type="button" aria-pressed={!isPublic} onClick={() => setIsPublic(false)} className={`${choice} ${!isPublic ? "border-primary" : "border-border"}`}><strong>Friends</strong><span className="mt-1 block text-xs text-muted-foreground">People you follow who follow you back</span></button>
            <button type="button" aria-pressed={isPublic} disabled={!list?.can_public} onClick={() => setIsPublic(true)} className={`${choice} ${isPublic ? "border-primary" : "border-border"}`}><strong>Public</strong><span className="mt-1 block text-xs text-muted-foreground">{list?.can_public ? "Anyone signed in can watch" : "For members approved as 18+"}</span></button>
          </div>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={movie} onChange={(e) => setMovie(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" /><span><strong>Movie night</strong><span className="block text-xs text-muted-foreground">Red curtains open for everyone who comes in</span></span></label>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" /><span>I'm 18 or older and I won't show anyone who doesn't want to be on the lives{isPublic && ". I know pictures from this live get safety-checked."}</span></label>
          <button type="submit" disabled={go.isPending || !title.trim() || !agreed} className="bg-primary px-5 py-4 text-xs font-bold tracking-wider text-primary-foreground disabled:opacity-40">{go.isPending ? "STARTING…" : "GO LIVE"}</button>
        </form>
      )}
      {list?.on && <Streaks userId={userId} />}
      {list?.on && <Plans userId={userId} canPublic={list.can_public} />}
    </div>
  );
}

/** Everyone on camera, side by side in one small picture. */
function picture(stage: HTMLElement | null) {
  const videos = [...(stage?.querySelectorAll<HTMLVideoElement>("video[data-live-video]") ?? [])].filter((v) => v.videoWidth);
  if (!videos.length) return null;
  const size = videos.length > 4 ? 768 : 512, across = Math.ceil(Math.sqrt(videos.length)), down = Math.ceil(videos.length / across), canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  videos.forEach((v, i) => {
    const w = size / across, h = size / down, scale = Math.min(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * scale, dh = v.videoHeight * scale;
    ctx.drawImage(v, (i % across) * w + (w - dw) / 2, Math.floor(i / across) * h + (h - dh) / 2, dw, dh);
  });
  return canvas.toDataURL("image/jpeg", 0.7);
}

export function LiveRoom({ liveId, userId, mini = false }: { liveId: string; userId: string; mini?: boolean }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const room = useLiveRoom(liveId, userId);
  const { state, over, checkNo, refresh, nudge, giveUpSpot, takeCamera, dropCamera } = room;
  const radio = useRadio(liveId, userId, state, nudge, room.musicLine), party = useParty(liveId, state, nudge);
  const stage = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const leave = () => { void qc.invalidateQueries({ queryKey: ["lives", userId] }); leaveLive(); if (!mini) void navigate({ to: "/" }); };
  const hosting = !!state?.me.host && !over;
  useEffect(() => setHosting(liveId, hosting), [liveId, hosting]);
  const work = useMutation({ mutationFn: (job: () => Promise<unknown>) => job(), onSuccess: nudge, onError: problem });

  useEffect(() => {
    if (handoff?.id !== liveId) return;
    const { stream } = handoff;
    handoff = null;
    takeCamera(stream);
  }, [liveId, takeCamera]);
  // The host opened the room without a camera (a refresh, say): turn it back on, unless they had it off.
  const hostNeedsCamera = !!state?.me.host && !room.mine, voice = !!state?.voice, wasOff = !!state?.stage.find((p) => p.user_id === userId)?.cam_off;
  useEffect(() => {
    if (!hostNeedsCamera) return;
    let on = true;
    openLiveCamera(voice, wasOff).then((s) => { if (on) takeCamera(s); else s.getTracks().forEach((t) => t.stop()); }, problem);
    return () => { on = false; };
  }, [hostNeedsCamera, voice, wasOff, takeCamera]);
  // On the panel with nothing to send: the app was reopened. Don't turn anybody's camera on by itself. Let them tap to go back up.
  const emptySpot = !!state && !state.me.host && state.me.role === "stage" && !room.mine;
  useEffect(() => {
    if (!emptySpot) return;
    const t = setTimeout(() => void giveUpSpot(), 2500);
    return () => clearTimeout(t);
  }, [emptySpot, giveUpSpot]);
  // Shows the live on the lock screen, and tells the phone that sound is meant to keep playing.
  const title = state?.title, host = state?.host.username;
  useEffect(() => {
    if (!title || !("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: `@${host}`, album: "WONTCHANGE Live" });
    navigator.mediaSession.playbackState = "playing";
    return () => { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = "none"; };
  }, [title, host]);
  useEffect(() => {
    if (!checkNo) return;
    const shot = picture(stage.current);
    if (shot) void checkLivePicture({ data: { liveId, picture: shot } }).then(refresh, () => undefined);
    // Only when the server hands out a new check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkNo, liveId]);

  if (mini && (over || !state)) return (
    <div role="status" className="dark fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-3 z-[60] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-2xl bg-neutral-900 py-1 pl-4 pr-1 text-sm text-white shadow-lg">{over ?? room.trouble ?? "Joining the live…"}<button type="button" aria-label={over ? "Close" : "Leave live"} onClick={leave} className="grid size-11 shrink-0 place-items-center"><X aria-hidden className="size-5" /></button></div>
  );
  if (over) return (
    <main className="fixed inset-0 z-[70] bg-background px-5 py-24 text-center"><h1 className="font-display text-3xl font-extrabold">{done.current ? "Your live is over." : over}</h1>{room.moved && <button type="button" onClick={reopenLive} className="mx-auto mt-6 block min-h-12 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">Use it here instead</button>}<button type="button" onClick={leave} className="mt-6 text-sm underline">Back to the feed</button></main>
  );
  if (!state) return <main className="fixed inset-0 z-[70] bg-background px-5 py-24 text-center text-sm text-muted-foreground"><p>{room.trouble ?? "Joining…"}</p><button type="button" onClick={leave} className="mt-6 min-h-11 underline">Back to the feed</button></main>;

  // Get the camera now, while they're tapping, so phones allow it. It's let go again if the live says no.
  const withCamera = (off: boolean, step: () => Promise<unknown>) => work.mutate(async () => { const stream = await openLiveCamera(state.voice, off); try { await step(); takeCamera(stream); } catch (e) { stream.getTracks().forEach((t) => t.stop()); throw e; } });

  const act: LiveActions = {
    leave,
    end: () => { done.current = state.me.host; work.mutate(() => endLive({ data: { liveId } })); },
    minimize: () => void navigate({ to: "/" }),
    expand: () => void navigate({ to: "/live/$id", params: { id: liveId } }),
    // Nothing is sent until the host lets them in.
    ask: (off) => withCamera(off, () => liveRpc("wc70_ask", { p_live: liveId, p_on: true })),
    stepUp: (off) => withCamera(off, () => liveRpc("wc72_step_up", { p_live: liveId })),
    stopAsking: () => work.mutate(async () => { await liveRpc("wc70_ask", { p_live: liveId, p_on: false }); dropCamera(); }),
    stepOff: () => work.mutate(() => takeOffLive({ data: { liveId } })),
    answer: (user, yes) => work.mutate(() => liveRpc("wc70_answer", { p_live: liveId, p_user: user, p_yes: yes })),
    mute: (user, on) => work.mutate(() => liveRpc("wc70_mute", { p_live: liveId, p_user: user, p_on: on })),
    takeOff: (user) => work.mutate(() => takeOffLive({ data: { liveId, userId: user } })),
    remove: (user, block) => work.mutate(async () => {
      await takeOffLive({ data: { liveId, userId: user, remove: true } });
      if (block) { const r = await supabase.from("wc3_blocks").insert({ blocker_id: userId, blocked_id: user }); if (r.error && r.error.code !== "23505") throw new Error("They're out of the live, but blocking didn't work. Block them from their profile."); blocksChanged(); }
    }),
    setQuiet: room.setQuiet,
    playSound: (id) => { void room.playSound(id).catch(() => problem(new Error("That sound didn't play. Try again."))); },
    stopSound: room.stopSound,
    allowSounds: (on) => work.mutate(() => liveRpc("wc71_sounds", { p_live: liveId, p_on: on })),
    startVote: (ask) => work.mutate(() => startVote({ data: { liveId, ask } })),
    vote: (id, choice) => work.mutate(() => liveRpc("wc71_vote", { p_vote: id, p_choice: choice })),
    endVote: (id) => work.mutate(() => liveRpc("wc71_end_vote", { p_vote: id })),
    pin: (id) => work.mutate(() => liveRpc("wc71_pin", { p_live: liveId, p_chat: id })),
    movieNight: (on) => work.mutate(() => liveRpc("wc71_movie_night", { p_live: liveId, p_on: on })),
    slow: (seconds) => work.mutate(() => liveRpc("wc71_slow", { p_live: liveId, p_seconds: seconds })),
    here: () => liveRpc("wc89_here", { p_live: liveId }) as Promise<LiveFound[]>,
    find: (text) => liveRpc("wc72_invite_find", { p_live: liveId, p_text: text }) as Promise<LiveFound[]>,
    invite: (user) => liveRpc("wc72_invite", { p_live: liveId, p_user: user }).then((r) => { toast.success(r === "wait" ? "Sent to the host to approve." : r === "watch" ? "Invited to watch. Only members approved as 18+ can go up in a public live." : "Invited. They can go up whenever they want."); return true; }, (e: unknown) => { problem(e); return false; }),
    answerInvite: (user, yes) => work.mutate(() => liveRpc("wc72_invite_answer", { p_live: liveId, p_user: user, p_yes: yes })),
    helper: (user, on) => work.mutate(() => liveRpc("wc72_helper", { p_live: liveId, p_user: user, p_on: on })),
    share: (user, muted, off) => work.mutate(() => liveRpc("wc70_share", { p_live: liveId, p_user: user, p_muted: muted, p_off: off })),
    options: (next) => work.mutate(() => liveRpc("wc70_options", { p_live: liveId, p_ask: next.ask, p_chat: next.chat, p_share: next.share })),
    setShareSound: room.setShareSound,
    // Closing the browser's "choose a screen" window isn't an error.
    setCleaning: room.setCleaning,
    setSharing: (on, movie, tab) => work.mutate(() => room.setSharing(on, movie, tab).catch((e: unknown) => { if (e instanceof NotATabError) throw e; if (e instanceof DOMException && e.name === "NotAllowedError") return; throw new Error("Couldn't share your screen. Try again."); })),
    setCamera: (on) => work.mutate(() => room.setCamera(on).catch((e: unknown) => { if (e instanceof BackgroundError) throw e; throw new Error("Couldn't turn your camera on. Check that your browser is allowed to use it."); })),
    flip: () => { void room.flip().catch((e: unknown) => problem(e instanceof BackgroundError ? e : new Error("Couldn't switch cameras."))); },
    heart: room.heart,
    say: (body) => sayInLive({ data: { liveId, body } }).then(() => { nudge(); return true; }, (e: unknown) => { problem(e); return false; }),
    report: (reason) => work.mutate(async () => { const r = await reportLive({ data: { liveId, reason } }); toast.success(r.stopped ? "Thanks. The live was stopped." : "Thanks. Moderators have been told."); }),
  };
  return <LiveRoomView mini={mini} state={state} userId={userId} streams={room.streams} sounds={room.sounds} shareSound={room.shareSound} mine={room.mine} quiet={room.quiet} camOff={cameraOff(room.mine)} backCam={backCamera(room.mine)} sharing={room.sharing} movie={room.movie} movieBy={room.movieBy} cleaning={room.cleaning} canShare={canShareScreen() || canPhoneShare()} homeScreenApp={(navigator as Navigator & { standalone?: boolean }).standalone === true} trouble={room.trouble} busy={work.isPending} stageRef={stage} act={act} resolveAvatar={liveAvatar} radio={radio} party={party} />;
}

/** Safety center: the public switch, who is approved as 18+, and how much of the free allowance is left. */
export function LiveStaff({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const key = ["live-staff", userId];
  const staff = useQuery({ queryKey: key, queryFn: () => liveRpc("wc70_staff") as Promise<LiveStaffState | null>, retry: false });
  const [name, setName] = useState("");
  const [sure, setSure] = useState(false);
  const work = useMutation({ mutationFn: (v: { fn: string; args: Record<string, unknown> }) => liveRpc(v.fn, v.args), onSuccess: () => { setName(""); setSure(false); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ["lives", userId] }); }, onError: problem });
  if (!staff.data) return null;
  const s = staff.data;
  const flip = (pub: boolean, on: boolean) => work.mutate({ fn: "wc70_set_switch", args: { p_public: pub, p_lives: on } });
  return (
    <section aria-label="Lives" className="mt-8 grid gap-4 border border-border bg-card p-4 text-sm">
      <h2 className="font-display text-lg font-bold">Lives</h2>
      <p className="text-muted-foreground">About {s.used_gb} of {s.month_gb} GB used this month. {s.checks_left} picture checks left today.</p>
      {!s.lives_on && <p>Lives are closed to members. Staff can still host friends lives to try it out.</p>}
      {s.admin && <div className="flex flex-wrap gap-2">
        <button type="button" disabled={work.isPending} onClick={() => flip(s.public_on, !s.lives_on)} className={smallButton}>{s.lives_on ? "TURN OFF LIVES" : "OPEN LIVES TO EVERYONE"}</button>
        <button type="button" disabled={work.isPending || !s.lives_on} onClick={() => flip(!s.public_on, s.lives_on)} className={smallButton}>{s.public_on ? "TURN OFF PUBLIC LIVES" : "TURN ON PUBLIC LIVES"}</button>
      </div>}
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() && sure) work.mutate({ fn: "wc70_set_adult", args: { p_username: name, p_on: true } }); }}>
        <h3 className="font-bold">Approved as 18+</h3>
        <p className="text-muted-foreground">They can host, chat and go on camera in public lives. Only approve people you know are 18 or older.</p>
        <input aria-label="Username to approve" maxLength={25} placeholder="@username" autoCapitalize="none" value={name} onChange={(e) => setName(e.target.value)} className="w-full max-w-xs rounded-md border border-border bg-background p-2.5 text-base" />
        <label className="flex items-center gap-2"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="size-4 accent-primary" />I know this person is 18 or older</label>
        <button type="submit" disabled={work.isPending || !name.trim() || !sure} className={`${smallButton} w-fit`}>APPROVE</button>
      </form>
      {s.adults.length > 0 && <ul className="grid gap-2">{s.adults.map((a) => <li key={a.id} className="flex items-center justify-between gap-3">@{a.username}<button type="button" disabled={work.isPending} className="text-xs underline" onClick={() => work.mutate({ fn: "wc70_set_adult", args: { p_username: a.username, p_on: false } })}>Remove approval</button></li>)}</ul>}
    </section>
  );
}
