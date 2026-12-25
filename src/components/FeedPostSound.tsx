import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { clipEnded } from "@/lib/song-clip";

const preferenceKey = "wontchange-feed-sound";
let soundEnabled: boolean | undefined;
let activePlayer: HTMLAudioElement | null = null;

function allowsSound() {
  if (soundEnabled === undefined) {
    try {
      soundEnabled = localStorage.getItem(preferenceKey) !== "off";
    } catch {
      soundEnabled = true;
    }
  }
  return soundEnabled;
}

function stop(player: HTMLAudioElement) {
  if (activePlayer === player) activePlayer = null;
  player.pause();
}

async function play(player: HTMLAudioElement) {
  if (activePlayer === player && !player.paused) return;
  if (activePlayer && activePlayer !== player) stop(activePlayer);
  activePlayer = player;
  try {
    await player.play();
  } catch (error) {
    if (activePlayer === player) activePlayer = null;
    throw error;
  }
}

export function FeedPostSound({ url, title }: { url: string; title: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const player = audio.current;
    const post = player?.closest("article");
    if (!player || !post) return;
    let inFocus = false;
    let frame = 0;
    function sync() {
      if (!player) return;
      if (!inFocus || document.hidden || !allowsSound()) {
        stop(player);
      } else if (!activePlayer) {
        void play(player).catch(() => {
          // Browsers can require the viewer to tap the sound button first.
        });
      }
    }

    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(
      ([entry]) => {
        inFocus = entry.isIntersecting;
        cancelAnimationFrame(frame);
        if (inFocus) frame = requestAnimationFrame(sync);
        else stop(player);
      },
      { rootMargin: "-49% 0px -49% 0px" },
    );
    observer?.observe(post);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
      stop(player);
    };
  }, []);

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    const enable = player.paused;
    soundEnabled = enable;
    try {
      localStorage.setItem(preferenceKey, enable ? "on" : "off");
    } catch {
      // The preference still applies during this session.
    }
    if (!enable) {
      if (activePlayer) stop(activePlayer);
      return;
    }
    try {
      await play(player);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.error("This song couldn’t play.");
      }
    }
  }

  const label = playing ? "Turn feed sound off" : `Play ${title || "post music"}`;
  return (
    <>
      <audio
        ref={audio}
        src={url}
        preload="none"
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => { if (clipEnded(event.currentTarget)) stop(event.currentTarget); }}
        onError={() => {
          const player = audio.current;
          if (player) stop(player);
          setPlaying(false);
        }}
      />
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-pressed={playing}
        onClick={() => void toggle()}
        className="grid size-9 place-items-center rounded-full bg-black/75 text-white focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {playing ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
      </button>
    </>
  );
}
