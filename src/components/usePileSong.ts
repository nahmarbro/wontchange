import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { profileExtrasQuery } from "@/lib/posts";
import { useCallDock } from "@/lib/call-dock";
import { useLiveDock } from "@/lib/live-dock";

const KEY = "wc-people-sound";

/**
 * Plays the profile song of whoever is on top of the pile while the pile is on screen.
 * Phones only allow sound after a touch, so when it's refused it starts with the next tap or swipe instead.
 */
export function usePileSong(username: string | null, next: string | null) {
  // One player for every song: once a phone lets it play, it may keep going from person to person.
  const player = useRef<HTMLAudioElement>(null);
  const pile = useRef<HTMLElement>(null);
  const [on, setOn] = useState(true);
  const [seen, setSeen] = useState(false);
  const [awake, setAwake] = useState(true);
  const [playing, setPlaying] = useState(false);
  const live = useLiveDock(), call = useCallDock(), busy = !!live.id || !!call;
  const song = useQuery({ ...profileExtrasQuery(username ?? ""), enabled: !!username, staleTime: 10 * 60_000 });
  useQuery({ ...profileExtrasQuery(next ?? ""), enabled: !!next && seen && on, staleTime: 10 * 60_000 });
  const url = (!busy && username && song.data?.music_url) || null;

  useEffect(() => { try { if (localStorage.getItem(KEY) === "off") setOn(false); } catch { /* Sound just starts on. */ } }, []);
  useEffect(() => {
    if (!pile.current || typeof IntersectionObserver === "undefined") return;
    // Scrolling down past most of the pile stops the music. Coming back up starts it again.
    const watch = new IntersectionObserver(([entry]) => setSeen(!!entry && entry.intersectionRatio >= 0.55), { threshold: [0, 0.55, 1] });
    watch.observe(pile.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const look = () => setAwake(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  const want = !!url && on && seen && awake;
  useEffect(() => {
    const audio = player.current;
    if (!audio) return;
    if (url && audio.getAttribute("src") !== url) audio.src = url;
    if (!want) { audio.pause(); return; }
    const start = () => { void audio.play().catch(() => undefined); };
    // The sound button decides for itself.
    const touched = (e: Event) => { if (audio.paused && !(e.target as Element | null)?.closest?.("[data-pile-sound]")) start(); };
    start();
    const touches = ["pointerup", "touchend", "click", "keydown"] as const;
    touches.forEach((t) => window.addEventListener(t, touched));
    return () => { touches.forEach((t) => window.removeEventListener(t, touched)); audio.pause(); };
  }, [want, url]);

  const toggle = useCallback(() => {
    const audio = player.current, next = !!audio?.paused;
    setOn(next);
    // Started right here, inside the tap, so phones allow it.
    if (next) void audio?.play().catch(() => undefined); else audio?.pause();
    try { localStorage.setItem(KEY, next ? "on" : "off"); } catch { /* It still works until they leave. */ }
  }, []);
  return { player, pile, playing, setPlaying, url, toggle };
}
