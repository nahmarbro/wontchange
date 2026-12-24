import type { RadioSource } from "./radio";

/** One song playing on this phone. YouTube and SoundCloud play in their own players, so the artist still gets the play. */
export type Player = { play(): void; pause(): void; seek(seconds: number): void; volume(percent: number): void; /** Seconds into the song. Null while it can't say. */ at(): Promise<number | null>; close(): void };
export type Heard = { ready(): void; ended(): void; /** The phone wants a tap first. */ blocked(): void; /** This song can't be played here. */ failed(): void };

const scripts = new Map<string, Promise<void>>();
function script(src: string) {
  const have = scripts.get(src);
  if (have) return have;
  const load = new Promise<void>((done, fail) => {
    const tag = document.createElement("script");
    tag.src = src; tag.async = true; tag.onload = () => done(); tag.onerror = () => { tag.remove(); scripts.delete(src); fail(new Error("blocked")); };
    document.head.append(tag);
  });
  scripts.set(src, load);
  return load;
}

type YtPlayer = { playVideo(): void; pauseVideo(): void; seekTo(s: number, ahead: boolean): void; setVolume(v: number): void; getCurrentTime(): number; destroy(): void };
type Yt = { Player: new (node: HTMLElement, options: unknown) => YtPlayer; ready(go: () => void): void };
type Widget = { bind(event: string, go: () => void): void; play(): void; pause(): void; seekTo(ms: number): void; setVolume(v: number): void; getPosition(go: (ms: number) => void): void };
type Sites = Window & { YT?: Yt; SC?: { Widget: (frame: HTMLIFrameElement) => Widget } };

function youtube(ref: string, box: HTMLElement, start: number, heard: Heard): Player {
  let player: YtPlayer | null = null, up = false, closed = false;
  void script("https://www.youtube.com/iframe_api").then(() => {
    const yt = (window as Sites).YT;
    yt?.ready(() => {
      if (closed) return;
      const node = document.createElement("div");
      box.replaceChildren(node);
      player = new yt.Player(node, {
        width: "100%", height: "100%", videoId: ref, playerVars: { autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(start), origin: location.origin },
        events: { onReady: () => { up = true; if (!closed) heard.ready(); }, onStateChange: (e: { data: number }) => { if (!closed && e.data === 0) heard.ended(); }, onAutoplayBlocked: () => { if (!closed) heard.blocked(); }, onError: () => { if (!closed) heard.failed(); } },
      });
    });
  }, () => heard.blocked());
  const on = (go: (p: YtPlayer) => void) => { if (up && player) go(player); };
  return {
    play: () => on((p) => p.playVideo()), pause: () => on((p) => p.pauseVideo()), seek: (s) => on((p) => p.seekTo(s, true)), volume: (v) => on((p) => p.setVolume(v)),
    at: async () => (up && player ? player.getCurrentTime() : null), close: () => { closed = true; player?.destroy(); box.replaceChildren(); },
  };
}

function soundcloud(ref: string, box: HTMLElement, heard: Heard): Player {
  let widget: Widget | null = null, closed = false;
  const frame = document.createElement("iframe");
  frame.allow = "autoplay"; frame.title = "SoundCloud"; frame.style.cssText = "width:100%;height:100%;border:0";
  frame.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(ref)}&auto_play=false&visual=false&show_comments=false&show_teaser=false`;
  box.replaceChildren(frame);
  void script("https://w.soundcloud.com/player/api.js").then(() => {
    const sc = (window as Sites).SC;
    if (closed || !sc) return;
    const w = sc.Widget(frame);
    w.bind("ready", () => { widget = w; if (!closed) heard.ready(); });
    w.bind("finish", () => { if (!closed) heard.ended(); });
    w.bind("error", () => { if (!closed) heard.failed(); });
  }, () => heard.blocked());
  return {
    play: () => widget?.play(), pause: () => widget?.pause(), seek: (s) => widget?.seekTo(s * 1000), volume: (v) => widget?.setVolume(v),
    at: () => new Promise((tell) => { if (!widget) { tell(null); return; } widget.getPosition((ms) => tell(ms / 1000)); setTimeout(() => tell(null), 1500); }),
    close: () => { closed = true; box.replaceChildren(); },
  };
}

function file(url: string, heard: Heard): Player {
  const audio = new Audio(url);
  let closed = false;
  audio.onloadedmetadata = () => { if (!closed) heard.ready(); };
  audio.onended = () => { if (!closed) heard.ended(); };
  return {
    play: () => { void audio.play().catch((e: unknown) => { if (!closed && e instanceof DOMException && e.name === "NotAllowedError") heard.blocked(); }); },
    pause: () => audio.pause(),
    seek: (s) => { if (audio.duration && s >= audio.duration) heard.ended(); else audio.currentTime = s; },
    volume: (v) => { audio.volume = Math.min(1, Math.max(0, v / 100)); },
    at: async () => (audio.readyState > 1 ? audio.currentTime : null),
    close: () => { closed = true; audio.pause(); audio.removeAttribute("src"); audio.load(); },
  };
}

/** `ref` is a ready address for library songs. */
export function openPlayer(source: Exclude<RadioSource, "spotify">, ref: string, box: HTMLElement, start: number, heard: Heard): Player {
  return source === "youtube" ? youtube(ref, box, start, heard) : source === "soundcloud" ? soundcloud(ref, box, heard) : file(ref, heard);
}
