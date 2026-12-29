/**
 * The camera and voice connection for a live. One connection both sends and receives, through Cloudflare Realtime.
 * Every step goes through `api` (the app's own server), which checks who is allowed before talking to Cloudflare.
 */
/** "screen" is the sound of a shared screen. It travels apart from the voice, so either can be muted alone. */
export type TrackKind = "audio" | "video" | "screen";
export type SentTrack = { mid: string; kind: TrackKind; /** Which one it is. Changes when they send a new one. */ part?: string };
/** `key` changes when anything about them does. `parts` says what each thing they send is, so only what changed is fetched again. */
export type Wanted = { id: string; key: string | null; parts?: Partial<Record<TrackKind, string>> | null };
export type LiveApi = {
  open(): Promise<unknown>;
  send(sdp: string, tracks: SentTrack[]): Promise<{ sdp: string }>;
  receive(personId: string, kinds?: TrackKind[]): Promise<{ sdp: string | null; tracks: SentTrack[] }>;
  finish(sdp: string): Promise<unknown>;
  stop(mids: string[]): Promise<unknown>;
};
type Handlers = { onStream(personId: string, stream: MediaStream | null, screenSound?: MediaStream | null): void; onLost(): void };

/** The more people are up, the smaller everyone's picture, so watching 19 people takes about as much data as watching 4. */
export function pictureFor(people: number) {
  return people > 9 ? { maxBitrate: 120_000, scaleResolutionDownBy: 2.5, maxFramerate: 15 } : people > 4 ? { maxBitrate: 250_000, scaleResolutionDownBy: 1.6, maxFramerate: 24 } : { maxBitrate: 500_000, scaleResolutionDownBy: 1, maxFramerate: 30 };
}
/** A shared screen needs more, or words turn to mush. */
const SCREEN_BITRATE = 2_000_000;

/** Gives the browser a moment to find its network addresses, so they travel inside the description itself. */
function gathered(pc: RTCPeerConnection, ms = 1500) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => { clearTimeout(timer); pc.removeEventListener("icegatheringstatechange", check); resolve(); };
    const check = () => { if (pc.iceGatheringState === "complete") done(); };
    const timer = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** Gives up on a request that never answers. One stuck request used to hold up everybody after it. */
export function within<T>(work: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out")), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, (e: unknown) => { clearTimeout(timer); reject(e); });
  });
}
const PATIENCE = 12_000;

/** What a picture has done so far: how much arrived, and how many frames could be shown. */
export type Seen = { bytes: number; frames: number };
/** Black: nothing was ever shown, or data keeps coming but none of it can be drawn. A still screen that sends nothing is fine. */
export const isBlack = (before: Seen, now: Seen) => now.frames === before.frames && (now.frames === 0 || now.bytes > before.bytes);
/** Somebody still up with nothing to send is most likely reconnecting. Their last picture stays this long. */
const GRACE = 8000;
type Line = { part: string; mid: string | null; track: MediaStreamTrack | null };
type Entry = { key: string | null; parts: Partial<Record<TrackKind, string>> | null; lines: Map<TrackKind, Line>; busy: boolean; emptySince: number };
/** They weren't there to connect to. Nothing is wrong with our own connection. */
export class NotThere extends Error {}
const LOOK_EVERY = 4000, BLACK_LOOKS = 2, FRESH_STARTS = 3;

export class LiveMedia {
  private pc: RTCPeerConnection | null = null;
  private opening: Promise<RTCPeerConnection> | null = null;
  private senders = new Map<TrackKind, RTCRtpSender>();
  /** Offers and answers must never overlap, so every step waits for the one before it. */
  private queue: Promise<unknown> = Promise.resolve();
  private receiving = new Map<string, Entry>();
  private retryAt = new Map<string, number>();
  private people = 1;
  private screen = false;
  private closed = false;
  private failures = 0;
  private lostTimer: ReturnType<typeof setTimeout> | undefined;
  private looking: ReturnType<typeof setInterval> | undefined;
  private seen = new Map<string, Seen & { entry: object; black: number }>();
  /** How many times each picture was asked for again. Someone who really has nothing to show isn't asked forever. */
  private fresh = new Map<string, number>();

  constructor(private api: LiveApi, private on: Handlers, private config: RTCConfiguration = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle" }) {}

  private step<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(() => { if (this.closed) throw new Error("closed"); return work(); });
    this.queue = next.catch(() => undefined);
    return next;
  }

  private ready() {
    this.opening ??= (async () => {
      const pc = new RTCPeerConnection(this.config);
      this.pc = pc;
      pc.addEventListener("connectionstatechange", () => {
        clearTimeout(this.lostTimer);
        if (this.closed) return;
        if (pc.connectionState === "failed") this.on.onLost();
        // Phones drop for a second when switching between wifi and data. Only give up if it lasts.
        else if (pc.connectionState === "disconnected") this.lostTimer = setTimeout(() => { if (!this.closed) this.on.onLost(); }, 8000);
      });
      await within(this.api.open(), PATIENCE);
      if (!this.closed) this.looking ??= setInterval(() => void this.look().catch(() => undefined), LOOK_EVERY);
      return pc;
    })().catch((e: unknown) => {
      // Forget it, or every later try would get this same failure back.
      this.opening = null; this.pc?.close(); this.pc = null;
      throw e;
    });
    return this.opening;
  }

  /** Just connects, with nothing to send yet. */
  open() { return this.step(async () => { await this.ready(); }); }

  /** Start sending your camera and microphone (or just the microphone). `screenSound` is a silent track kept ready for sharing a screen. */
  send(stream: MediaStream, screenSound?: MediaStreamTrack | null) {
    return this.step(async () => {
      const pc = await this.ready();
      const tracks: { kind: TrackKind; track: MediaStreamTrack }[] = stream.getTracks().map((track) => ({ kind: track.kind as TrackKind, track }));
      if (screenSound) tracks.push({ kind: "screen", track: screenSound });
      const sending = tracks.map(({ kind, track }) => ({
        kind,
        via: pc.addTransceiver(track, { direction: "sendonly", ...(track.kind === "video" ? { sendEncodings: [pictureFor(this.people)] } : {}) }),
      }));
      for (const s of sending) this.senders.set(s.kind, s.via.sender);
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      const answer = await within(this.api.send(pc.localDescription!.sdp, sending.map((s) => ({ mid: s.via.mid!, kind: s.kind }))), PATIENCE);
      await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    });
  }

  /** Swap what you're sending (camera, screen or microphone) without reconnecting. */
  async replace(track: MediaStreamTrack, screen = false) {
    const sender = this.senders.get(track.kind as TrackKind);
    if (!sender) return;
    await sender.replaceTrack(track);
    if (track.kind !== "video") return;
    this.screen = screen;
    await this.size();
  }

  /** How many people are on the panel now. */
  crowd(people: number) {
    if (people === this.people) return;
    this.people = people;
    void this.size();
  }
  private async size() {
    const sender = this.senders.get("video"), settings = sender?.getParameters();
    if (!settings?.encodings[0]) return;
    Object.assign(settings.encodings[0], this.screen ? { maxBitrate: SCREEN_BITRATE, scaleResolutionDownBy: 1, maxFramerate: 30 } : pictureFor(this.people));
    await sender!.setParameters(settings).catch(() => undefined);
  }

  /** Match what we receive to who is on camera now. */
  want(people: Wanted[]) {
    const wanted = new Map(people.map((p) => [p.id, p] as const));
    for (const [id, has] of [...this.receiving]) {
      const p = wanted.get(id);
      // Without parts there's only one key for everything, so a new one means starting them over.
      if (!p || (!p.parts && p.key !== has.key)) this.drop(id);
    }
    for (const [id, p] of wanted) {
      let entry = this.receiving.get(id);
      if (!p.key) {
        if (!entry) continue;
        entry.emptySince ||= Date.now();
        if (Date.now() - entry.emptySince > GRACE) this.drop(id);
        continue;
      }
      if (!entry) { entry = { key: p.key, parts: null, lines: new Map(), busy: false, emptySince: 0 }; this.receiving.set(id, entry); }
      const now = entry;
      now.key = p.key; now.parts = p.parts ?? null; now.emptySince = 0;
      // The camera is missing for a moment while somebody reconnects, so an old picture waits for the new one. Sound that stopped can go.
      for (const kind of ["audio", "screen"] as const) if (now.parts && !now.parts[kind] && now.lines.has(kind)) this.cut(id, now, kind);
      if (now.busy || !this.missing(now) || (this.retryAt.get(id) ?? 0) > Date.now()) continue;
      now.busy = true;
      void this.step(() => this.receive(id, now)).then(() => { this.failures = 0; now.busy = false; }, (e: unknown) => {
        now.busy = false;
        if (this.closed || this.receiving.get(id) !== now) return;
        // They may have just stepped off, or their camera is still starting. Try again shortly.
        if (!now.lines.size) this.receiving.delete(id);
        this.retryAt.set(id, Date.now() + 4000);
        // A connection left half-changed never recovers by itself. Start a new one. Somebody who can't be reached is no reason to lose everybody else.
        if (!(e instanceof NotThere) && ++this.failures >= 3) { this.failures = 0; this.on.onLost(); }
      });
    }
  }
  /** What still has to be fetched: some kinds, or everything when the parts aren't known. Null when nothing is. */
  private missing(entry: Entry): TrackKind[] | "all" | null {
    if (!entry.parts) return entry.lines.size ? null : "all";
    const kinds = (Object.keys(entry.parts) as TrackKind[]).filter((k) => entry.lines.get(k)?.part !== entry.parts![k]);
    return kinds.length ? kinds : null;
  }
  private show(id: string, entry: Entry) {
    const track = (kind: TrackKind) => { const t = entry.lines.get(kind)?.track; return t ? [t] : []; };
    const screen = track("screen");
    this.on.onStream(id, new MediaStream([...track("audio"), ...track("video")]), screen.length ? new MediaStream(screen) : null);
  }
  private stop(mids: (string | null | undefined)[]) {
    const real = mids.filter((m): m is string => !!m);
    if (real.length) void this.step(() => within(this.api.stop(real), PATIENCE)).catch(() => undefined);
  }
  private cut(id: string, entry: Entry, kind: TrackKind) {
    const line = entry.lines.get(kind);
    entry.lines.delete(kind); this.show(id, entry); this.stop([line?.mid]);
  }
  private drop(id: string) {
    const has = this.receiving.get(id);
    if (!has) return;
    this.receiving.delete(id);
    this.on.onStream(id, null);
    this.stop([...has.lines.values()].map((l) => l.mid));
  }

  private async receive(id: string, entry: Entry) {
    if (this.receiving.get(id) !== entry) return;
    const pc = await this.ready(), need = this.missing(entry);
    if (!need) return;
    const offer = await within(this.api.receive(id, need === "all" ? undefined : need), PATIENCE).catch((e: unknown) => { throw e instanceof Error && e.message !== "Timed out" ? new NotThere(e.message) : e; });
    const mids = offer.tracks.map((t) => t.mid);
    if (offer.sdp) {
      await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      await within(this.api.finish(pc.localDescription!.sdp), PATIENCE);
    }
    if (this.receiving.get(id) !== entry) { if (mids.length) await within(this.api.stop(mids), PATIENCE); return; }
    const vias = pc.getTransceivers?.() ?? [], old: (string | null | undefined)[] = [];
    for (const { mid, kind, part } of offer.tracks) {
      old.push(entry.lines.get(kind)?.mid);
      entry.lines.set(kind, { mid, part: part ?? entry.parts?.[kind] ?? "", track: vias.find((t) => t.mid === mid)?.receiver.track ?? null });
    }
    // Asked for, but there's nothing of that kind to have. Remember, so it isn't asked for over and over.
    if (need !== "all") for (const kind of need) if (!offer.tracks.some((t) => t.kind === kind)) { old.push(entry.lines.get(kind)?.mid); entry.lines.set(kind, { mid: null, part: entry.parts?.[kind] ?? "", track: null }); }
    if (need === "all" && !offer.tracks.length) entry.lines.set("audio", { mid: null, part: "", track: null });
    // The new one is up before the old one goes, so nobody sees a gap.
    this.show(id, entry);
    this.stop(old);
  }

  /** Asks again for anybody whose picture is stuck on black, which starts it with a whole new frame. */
  async look() {
    const pc = this.pc;
    // Phones stop drawing while you're away, so nothing seen then counts.
    if (this.closed || !pc || pc.connectionState !== "connected" || (typeof document !== "undefined" && document.visibilityState !== "visible")) { this.seen.clear(); return; }
    for (const [id, entry] of [...this.receiving]) {
      const via = pc.getTransceivers().find((t) => t.mid !== null && t.mid === entry.lines.get("video")?.mid);
      if (!via) continue;
      const found: Seen[] = [];
      (await via.receiver.getStats()).forEach((s) => { if (s.type === "inbound-rtp") found.push({ bytes: s.bytesReceived ?? 0, frames: s.framesDecoded ?? 0 }); });
      const now = found[0];
      if (this.closed || this.pc !== pc) return;
      if (!now || this.receiving.get(id) !== entry) continue;
      const before = this.seen.get(id), known = before?.entry === entry.lines.get("video") ? before : null;
      const black = known && isBlack(known, now) ? known.black + 1 : 0, times = `${id} ${entry.lines.get("video")?.part || entry.key}`;
      if (black < BLACK_LOOKS || (this.fresh.get(times) ?? 0) >= FRESH_STARTS) { this.seen.set(id, { ...now, entry: entry.lines.get("video")!, black }); continue; }
      // The next check-in asks for them again.
      this.fresh.set(times, (this.fresh.get(times) ?? 0) + 1);
      this.seen.delete(id);
      // Only the picture, so their voice never cuts out.
      if (entry.parts) this.cut(id, entry, "video"); else this.drop(id);
    }
  }

  /** Back from another app: don't wait to find out the connection died while you were away. */
  check() {
    if (!this.closed && (this.pc?.connectionState === "disconnected" || this.pc?.connectionState === "failed")) this.on.onLost();
  }

  close() {
    this.closed = true;
    clearTimeout(this.lostTimer); clearInterval(this.looking);
    this.pc?.close();
    for (const id of this.receiving.keys()) this.on.onStream(id, null);
    this.receiving.clear();
  }
}
