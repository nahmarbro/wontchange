import { NotThere, within } from "./live-media";
import { finishReceiving, openLiveVoice, receiveLiveTracks, sendLiveVoice, stopReceiving } from "./live.functions";
import { livePrefs } from "./live-prefs";
import { askVoice, canAppVoice } from "./native";

/**
 * The iPhone app can play and send a live's sound by itself, which is the only way an iPhone can change volumes. The page keeps the pictures.
 * It's a switch in Settings, Voice, and off unless somebody turns it on. The other half is ios/App/AppVoice.swift.
 */
export const wantsAppVoice = () => canAppVoice() && livePrefs().appSound;

type Kind = "audio" | "screen";
type Note = { lost?: boolean; levels?: Record<string, number> };
const PATIENCE = 12_000;
let now: AppVoice | null = null;
/** How loud each person should be, kept here so it's ready before they are. */
const loudness = new Map<string, number>();
const ears = new Map<string, (level: number) => void>();
/** Is the live that's open now using the app's sound? Decided when joining, so flipping the switch can't cut it in half. */
let using = false;
export const usingAppVoice = () => using;
export const beginAppVoice = (on: boolean) => { using = on; };

export function appLoud(person: string, kind: Kind, loud: number) {
  loudness.set(`${person} ${kind}`, loud);
  now?.turn(person);
}
export function watchAppTalking(person: string, onLevel: (level: number) => void) {
  ears.set(person, onLevel);
  return () => { if (ears.get(person) === onLevel) ears.delete(person); onLevel(0); };
}

export class AppVoice {
  private queue: Promise<unknown> = Promise.resolve();
  private opening: Promise<string> | null = null;
  private receiving = new Map<string, { key: string; lines: { mid: string; kind: Kind }[] }>();
  private retryAt = new Map<string, number>();
  private failures = 0;
  private closed = false;
  private opened = false;
  private sending: Promise<void> | null = null;
  /** Somebody asked for your voice to go out, and whether it does now. */
  started = false; sent = false;
  /** Proves to the server that this sound is yours, so it can stay up when only the page has to connect again. */
  pass: string | null = null;

  /** `first` opens the page's own connection, which the server needs before this one. */
  constructor(private liveId: string, private first: () => Promise<unknown>, private lost: () => void) {
    now = this;
    (window as unknown as { wcAppVoice?: (note: Note) => void }).wcAppVoice = (note) => this.hear(note);
  }

  private hear(note: Note) {
    if (this.closed) return;
    // Coming back to the app can bring an old "lost" about the connection before this one. That must not end the new one.
    if (note.lost) { if (this.opened) this.lost(); return; }
    if (!note.levels) return;
    const level = (n = 0) => Math.round(Math.min(1, Math.max(0, n - 0.012) * 7) * 50) / 50;
    ears.get("me")?.(level(note.levels["me"]));
    for (const [id, { lines }] of this.receiving) { const line = lines.find((l) => l.kind === "audio"); if (line) ears.get(id)?.(level(note.levels[line.mid])); }
  }

  private step<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(() => { if (this.closed) throw new Error("closed"); return work(); });
    this.queue = next.catch(() => undefined);
    return next;
  }
  private ready() {
    this.opening ??= (async () => {
      await this.first();
      const { pass } = await within(openLiveVoice({ data: { liveId: this.liveId } }), PATIENCE);
      if (this.closed) throw new Error("closed");
      await askVoice("Open", { pass });
      this.opened = true; this.pass = pass;
      return pass;
    })().catch((e: unknown) => { this.opening = null; throw e; });
    return this.opening;
  }

  /** Starts sending your voice, once. */
  send() {
    return this.sending ??= this.step(async () => {
      const pass = await this.ready();
      const offer = await within(askVoice<{ sdp: string; mid: string }>("Send"), 60_000);
      const answer = await within(sendLiveVoice({ data: { liveId: this.liveId, pass, ...offer } }), PATIENCE);
      await askVoice("Answer", answer);
      this.sent = true;
    });
  }
  mic(on: boolean, percent: number) { void askVoice("Mic", { on, loud: percent / 100 }).catch(() => undefined); }

  turn(person: string) {
    for (const { mid, kind } of this.receiving.get(person)?.lines ?? []) void askVoice("Loud", { mid, loud: loudness.get(`${person} ${kind}`) ?? (kind === "screen" ? 0 : 1) }).catch(() => undefined);
  }

  /** Match who is heard to who is up now. `key` changes when somebody reconnects. */
  want(people: { id: string; key: string | null }[]) {
    const wanted = new Map(people.flatMap((p) => (p.key ? [[p.id, p.key] as const] : [])));
    for (const [id, has] of [...this.receiving]) {
      if (wanted.get(id) === has.key) continue;
      this.receiving.delete(id);
      if (has.lines.length) this.stop(has.lines);
    }
    for (const [id, key] of wanted) {
      if (this.receiving.has(id) || (this.retryAt.get(id) ?? 0) > Date.now()) continue;
      const entry = { key, lines: [] as { mid: string; kind: Kind }[] };
      this.receiving.set(id, entry);
      void this.step(() => this.receive(id, entry)).then(() => { this.failures = 0; }, (e: unknown) => {
        if (this.closed || this.receiving.get(id) !== entry) return;
        this.receiving.delete(id);
        this.retryAt.set(id, Date.now() + 4000);
        if (!(e instanceof NotThere) && ++this.failures >= 3) { this.failures = 0; this.lost(); }
      });
    }
  }
  private stop(lines: { mid: string }[]) {
    void this.step(async () => { const pass = await this.ready(); await within(stopReceiving({ data: { liveId: this.liveId, pass, mids: lines.map((l) => l.mid) } }), PATIENCE); }).catch(() => undefined);
  }
  private async receive(id: string, entry: { key: string; lines: { mid: string; kind: Kind }[] }) {
    if (this.receiving.get(id) !== entry) return;
    const pass = await this.ready();
    const offer = await within(receiveLiveTracks({ data: { liveId: this.liveId, personId: id, pass } }), PATIENCE).catch((e: unknown) => { throw e instanceof Error && e.message !== "Timed out" ? new NotThere(e.message) : e; });
    entry.lines = offer.tracks.map((t) => ({ mid: t.mid, kind: t.kind as Kind }));
    // First, so nobody you turned down comes in loud.
    this.turn(id);
    if (offer.sdp) {
      const { sdp } = await within(askVoice<{ sdp: string }>("Offer", { sdp: offer.sdp }), PATIENCE);
      await within(finishReceiving({ data: { liveId: this.liveId, pass, sdp } }), PATIENCE);
    }
    if (this.receiving.get(id) !== entry) { if (entry.lines.length) this.stop(entry.lines); return; }
    this.turn(id);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (now === this) now = null;
    this.receiving.clear();
    void askVoice("Close").catch(() => undefined);
  }
}
