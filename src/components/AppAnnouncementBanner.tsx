import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnnouncementCard } from "@/components/AnnouncementCard";
import { appAnnouncementQuery } from "@/lib/posts";
import { supabase } from "@/integrations/supabase/client";

const dismissedKey = "wontchange:dismissed-announcement";

export function AppAnnouncementBanner() {
  const { data, refetch } = useQuery({ ...appAnnouncementQuery(), refetchInterval: 60_000 });
  // New announcements arrive through the live connection below; the timer is only a fallback.
  useEffect(() => {
    const refresh = () => { void refetch(); };
    const channel = supabase.channel("app-announcement-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "posts" }, refresh)
      .subscribe(status => { if (status === "SUBSCRIBED") refresh(); });
    return () => { void supabase.removeChannel(channel); };
  }, [refetch]);
  return data?.text ? <Announcement key={data.id} id={data.id} text={data.text} expiresAt={data.expiresAt} /> : null;
}

function Announcement({ id, text, expiresAt }: { id: string; text: string; expiresAt: string }) {
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const remaining = useRef(Math.min(90_000, Math.max(30_000, text.length * 90)));

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(dismissedKey) === id);
    } catch {
      // The current page can still dismiss the banner.
    }
    const sync = () => setVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [id]);

  useEffect(() => {
    if (!visible || dismissed) return;
    const expiresIn = Date.parse(expiresAt) - Date.now();
    const started = Date.now();
    const readTime = remaining.current;
    const timeout = window.setTimeout(() => {
      if (!paused && readTime <= expiresIn) {
        try { localStorage.setItem(dismissedKey, id); } catch { /* Storage can be unavailable. */ }
      }
      setDismissed(true);
    }, Math.max(0, paused ? expiresIn : Math.min(expiresIn, readTime)));
    return () => {
      window.clearTimeout(timeout);
      if (!paused) remaining.current = Math.max(0, readTime - (Date.now() - started));
    };
  }, [visible, paused, dismissed, expiresAt, id]);

  const dismiss = useCallback(() => {
    try { localStorage.setItem(dismissedKey, id); } catch { /* Storage can be unavailable. */ }
    setDismissed(true);
  }, [id]);

  if (!visible || dismissed || Date.parse(expiresAt) <= Date.now()) return null;

  return <AnnouncementCard id={id} text={text} onClose={dismiss} onReading={setPaused} />;
}
