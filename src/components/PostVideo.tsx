import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

let playingFeedVideo: HTMLVideoElement | null = null;

export function PostVideo({
  url,
  autoPlayInView = false,
  pauseOutOfView = false,
  natural = false,
}: {
  url: string;
  autoPlayInView?: boolean;
  pauseOutOfView?: boolean;
  natural?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const scrollingPause = useRef(false);
  const [muted, setMuted] = useState(false);
  // A feed can hold dozens of videos; only the ones near the screen get to download anything.
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");

  useEffect(() => {
    const video = videoRef.current;
    if (near || !video || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !pauseOutOfView || typeof IntersectionObserver === "undefined") return;
    let inView = false;

    function update() {
      if (!video) return;
      if (!inView || document.hidden) {
        if (!video.paused) {
          scrollingPause.current = true;
          video.pause();
        }
      } else if (autoPlayInView && video.paused && !video.ended && !userPaused.current) {
        void video.play().catch(() => {
          // If the browser blocks autoplay with sound, the native Play control remains available.
        });
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.6;
      update();
    }, { threshold: 0.6 });
    observer.observe(video);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      if (playingFeedVideo === video) playingFeedVideo = null;
    };
  }, [autoPlayInView, pauseOutOfView]);

  return (
    <div className="relative">
      <video
        ref={videoRef}
        src={url.includes("#") ? url : url + "#t=0.001"}
        controls
        playsInline
        preload={near ? "metadata" : "none"}
        className={`${natural ? "h-auto max-h-[75dvh] object-contain" : "aspect-[4/5] object-scale-down"} w-full bg-background`}
        onPlay={(event) => {
          userPaused.current = false;
          if (autoPlayInView) {
            const previous = playingFeedVideo;
            playingFeedVideo = event.currentTarget;
            if (previous !== playingFeedVideo) previous?.pause();
          }
        }}
        onPause={(event) => {
          if (playingFeedVideo === event.currentTarget) playingFeedVideo = null;
          if (!scrollingPause.current && !videoRef.current?.ended) userPaused.current = true;
          scrollingPause.current = false;
        }}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
      />
      <button
        type="button"
        title={muted ? "Unmute video" : "Mute video"}
        aria-label={muted ? "Unmute video" : "Mute video"}
        onClick={() => {
          const video = videoRef.current;
          if (video) video.muted = !video.muted;
        }}
        className="absolute top-2 right-2 grid size-9 place-items-center rounded-full bg-black/75 text-white focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
