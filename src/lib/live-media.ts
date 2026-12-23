/**
 * The camera and voice connection for a live. One connection both sends and receives, through Cloudflare Realtime.
 * Every step goes through `api` (the app's own server), which checks who is allowed before talking to Cloudflare.
 */
export type SentTrack = { mid: string; kind: "audio" | "video" };
export type LiveApi = {
  open(): Promise<unknown>;
  send(sdp: string, tracks: SentTrack[]): Promise<{ sdp: string }>;
  receive(personId: string): Promise<{ sdp: string | null; tracks: SentTrack[] }>;
  finish(sdp: string): Promise<unknown>;
  stop(mids: string[]): Promise<unknown>;
};
type Handlers = { onStream(personId: string, stream: MediaStream | null): void; onLost(): void };

const VIDEO_BITRATE = 500_000;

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

export class LiveMedia {
  private pc: RTCPeerConnection | null = null;
  private opening: Promise<RTCPeerConnection> | null = null;
  /** Offers and answers must never overlap, so every step waits for the one before it. */
  private queue: Promise<unknown> = Promise.resolve();
  private receiving = new Map<string, { key: string; mids: string[] }>();
  private retryAt = new Map<string, number>();
  private closed = false;
  private lostTimer: ReturnType<typeof setTimeout> | undefined;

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
      await this.api.open();
      return pc;
    })();
    return this.opening;
  }

  /** Start sending your camera and microphone (or just the microphone). */
  send(stream: MediaStream) {
    return this.step(async () => {
      const pc = await this.ready();
      const sending = stream.getTracks().map((track) => ({
        kind: track.kind as "audio" | "video",
        via: pc.addTransceiver(track, { direction: "sendonly", ...(track.kind === "video" ? { sendEncodings: [{ maxBitrate: VIDEO_BITRATE }] } : {}) }),
      }));
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      const answer = await this.api.send(pc.localDescription!.sdp, sending.map((s) => ({ mid: s.via.mid!, kind: s.kind })));
      await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    });
  }

  /** Swap what you're sending (camera, screen or sound) without reconnecting. */
  async replace(track: MediaStreamTrack) {
    const sender = this.pc?.getSenders().find((s) => s.track?.kind === track.kind);
    await sender?.replaceTrack(track);
  }

  /** Match what we receive to who is on camera now. `key` changes when somebody reconnects. */
  want(people: { id: string; key: string | null }[]) {
    const wanted = new Map(people.flatMap((p) => (p.key ? [[p.id, p.key] as const] : [])));
    for (const [id, has] of [...this.receiving]) {
      if (wanted.get(id) === has.key) continue;
      this.receiving.delete(id);
      this.on.onStream(id, null);
      if (has.mids.length) void this.step(() => this.api.stop(has.mids)).catch(() => undefined);
    }
    for (const [id, key] of wanted) {
      if (this.receiving.has(id) || (this.retryAt.get(id) ?? 0) > Date.now()) continue;
      const entry = { key, mids: [] as string[] };
      this.receiving.set(id, entry);
      void this.step(() => this.receive(id, entry)).catch(() => {
        if (this.closed || this.receiving.get(id) !== entry) return;
        // They may have just stepped off, or their camera is still starting. Try again shortly.
        this.receiving.delete(id);
        this.retryAt.set(id, Date.now() + 4000);
      });
    }
  }

  private async receive(id: string, entry: { key: string; mids: string[] }) {
    if (this.receiving.get(id) !== entry) return;
    const pc = await this.ready();
    const offer = await this.api.receive(id);
    entry.mids = offer.tracks.map((t) => t.mid);
    if (offer.sdp) {
      await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      await this.api.finish(pc.localDescription!.sdp);
    }
    if (this.receiving.get(id) !== entry) { await this.api.stop(entry.mids); return; }
    const tracks = pc.getTransceivers().filter((t) => t.mid !== null && entry.mids.includes(t.mid)).map((t) => t.receiver.track);
    this.on.onStream(id, new MediaStream(tracks));
  }

  close() {
    this.closed = true;
    clearTimeout(this.lostTimer);
    this.pc?.close();
    for (const id of this.receiving.keys()) this.on.onStream(id, null);
    this.receiving.clear();
  }
}
