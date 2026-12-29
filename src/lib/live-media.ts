/**
 * The camera and voice connection for a live. One connection both sends and receives, through Cloudflare Realtime.
 * Every step goes through `api` (the app's own server), which checks who is allowed before talking to Cloudflare.
 */
/** "screen" is the sound of a shared screen. It travels apart from the voice, so either can be muted alone. */
export type TrackKind = "audio" | "video" | "screen";
export type SentTrack = { mid: string; kind: TrackKind };
export type LiveApi = {
  open(): Promise<unknown>;
  send(sdp: string, tracks: SentTrack[]): Promise<{ sdp: string }>;
  receive(personId: string): Promise<{ sdp: string | null; tracks: SentTrack[] }>;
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
const LOOK_EVERY = 4000, BLACK_LOOKS = 2, FRESH_STARTS = 3;

export class LiveMedia {
  private pc: RTCPeerConnection | null = null;
  private opening: Promise<RTCPeerConnection> | null = null;
  private senders = new Map<TrackKind, RTCRtpSender>();
  /** Offers and answers must never overlap, so every step waits for the one before it. */
  private queue: Promise<unknown> = Promise.resolve();
  private receiving = new Map<string, { key: string; mids: string[] }>();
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

  /** Match what we receive to who is on camera now. `key` changes when somebody reconnects. */
  want(people: { id: string; key: string | null }[]) {
    const wanted = new Map(people.flatMap((p) => (p.key ? [[p.id, p.key] as const] : [])));
    for (const [id, has] of [...this.receiving]) {
      if (wanted.get(id) === has.key) continue;
      this.receiving.delete(id);
      this.on.onStream(id, null);
      if (has.mids.length) void this.step(() => within(this.api.stop(has.mids), PATIENCE)).catch(() => undefined);
    }
    for (const [id, key] of wanted) {
      if (this.receiving.has(id) || (this.retryAt.get(id) ?? 0) > Date.now()) continue;
      const entry = { key, mids: [] as string[] };
      this.receiving.set(id, entry);
      void this.step(() => this.receive(id, entry)).then(() => { this.failures = 0; }, () => {
        if (this.closed || this.receiving.get(id) !== entry) return;
        // They may have just stepped off, or their camera is still starting. Try again shortly.
        this.receiving.delete(id);
        this.retryAt.set(id, Date.now() + 4000);
        // A connection left half-changed never recovers by itself. Start a new one.
        if (++this.failures >= 3) { this.failures = 0; this.on.onLost(); }
      });
    }
  }

  private async receive(id: string, entry: { key: string; mids: string[] }) {
    if (this.receiving.get(id) !== entry) return;
    const pc = await this.ready();
    const offer = await within(this.api.receive(id), PATIENCE);
    entry.mids = offer.tracks.map((t) => t.mid);
    if (offer.sdp) {
      await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      await within(this.api.finish(pc.localDescription!.sdp), PATIENCE);
    }
    if (this.receiving.get(id) !== entry) { await within(this.api.stop(entry.mids), PATIENCE); return; }
    const sound = new Set(offer.tracks.filter((t) => t.kind === "screen").map((t) => t.mid));
    const mine = pc.getTransceivers().filter((t) => t.mid !== null && entry.mids.includes(t.mid));
    const pick = (screen: boolean) => mine.filter((t) => sound.has(t.mid!) === screen).map((t) => t.receiver.track);
    this.on.onStream(id, new MediaStream(pick(false)), sound.size ? new MediaStream(pick(true)) : null);
  }

  /** Asks again for anybody whose picture is stuck on black, which starts it with a whole new frame. */
  async look() {
    const pc = this.pc;
    // Phones stop drawing while you're away, so nothing seen then counts.
    if (this.closed || !pc || pc.connectionState !== "connected" || (typeof document !== "undefined" && document.visibilityState !== "visible")) { this.seen.clear(); return; }
    for (const [id, entry] of [...this.receiving]) {
      const via = pc.getTransceivers().find((t) => t.mid !== null && entry.mids.includes(t.mid) && t.receiver.track.kind === "video");
      if (!via) continue;
      const found: Seen[] = [];
      (await via.receiver.getStats()).forEach((s) => { if (s.type === "inbound-rtp") found.push({ bytes: s.bytesReceived ?? 0, frames: s.framesDecoded ?? 0 }); });
      const now = found[0];
      if (this.closed || this.pc !== pc) return;
      if (!now || this.receiving.get(id) !== entry) continue;
      const before = this.seen.get(id), known = before?.entry === entry ? before : null;
      const black = known && isBlack(known, now) ? known.black + 1 : 0, times = `${id} ${entry.key}`;
      if (black < BLACK_LOOKS || (this.fresh.get(times) ?? 0) >= FRESH_STARTS) { this.seen.set(id, { ...now, entry, black }); continue; }
      // The next check-in asks for them again.
      this.fresh.set(times, (this.fresh.get(times) ?? 0) + 1);
      this.seen.delete(id); this.receiving.delete(id);
      this.on.onStream(id, null);
      void this.step(() => within(this.api.stop(entry.mids), PATIENCE)).catch(() => undefined);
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
