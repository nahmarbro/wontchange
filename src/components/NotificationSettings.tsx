import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchPushPublicKey, pushSupport, urlBase64ToUint8Array, type PushSupport } from "@/lib/push";

type Prefs = { messages: boolean; posts: boolean };
const DEFAULT_PREFS: Prefs = { messages: true, posts: true };

export const detect = (): PushSupport =>
  typeof window === "undefined" ? "unsupported" : pushSupport({ win: window as never, nav: navigator as never });

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Signs this device up. Call it only after the person has allowed notifications. */
export async function registerDevice() {
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const key = await fetchPushPublicKey(import.meta.env.VITE_SUPABASE_URL ?? "");
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) as BufferSource }));
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("This device can't receive notifications.");
  const saved = await supabase.rpc("wc65_push_subscribe", { p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth });
  if (saved.error) {
    await sub.unsubscribe().catch(() => undefined);
    throw new Error(saved.error.message);
  }
}

/** Settings > Notifications: turn push on for this device and choose what to be notified about. */
export function NotificationSettings({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [support, setSupport] = useState<PushSupport>("unsupported");
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [note, setNote] = useState("");
  useEffect(() => {
    setSupport(detect());
    if (typeof Notification !== "undefined") setPermission(Notification.permission);
  }, []);
  const device = useQuery({
    queryKey: ["push-device"],
    enabled: support === "ready",
    retry: false,
    queryFn: async () => Boolean(await currentSubscription()),
  });
  const prefs = useQuery({
    queryKey: ["push-prefs", userId],
    retry: false,
    queryFn: async (): Promise<Prefs> => {
      const r = await supabase.from("wc65_push_prefs").select("messages,posts").eq("user_id", userId).maybeSingle();
      if (r.error) throw new Error("Could not load your notification settings.");
      return (r.data as Prefs | null) ?? DEFAULT_PREFS;
    },
  });
  const turnOn = useMutation({
    mutationFn: async () => {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") throw new Error("Notifications are blocked. Allow them for this site in your browser or phone settings, then try again.");
      await registerDevice();
    },
    onMutate: () => setNote(""),
    onSuccess: () => { setNote("Notifications are on for this device."); void qc.invalidateQueries({ queryKey: ["push-device"] }); },
  });
  const turnOff = useMutation({
    mutationFn: async () => {
      const sub = await currentSubscription();
      if (!sub) return;
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      const r = await supabase.rpc("wc65_push_unsubscribe", { p_endpoint: endpoint });
      if (r.error) throw new Error(r.error.message);
    },
    onMutate: () => setNote(""),
    onSuccess: () => { setNote("Notifications are off for this device."); void qc.invalidateQueries({ queryKey: ["push-device"] }); },
  });
  const setPref = useMutation({
    mutationFn: async (next: Prefs) => {
      const r = await supabase.rpc("wc65_set_push_prefs", { p_messages: next.messages, p_posts: next.posts });
      if (r.error) throw new Error(r.error.message);
      return next;
    },
    onSuccess: (next) => qc.setQueryData(["push-prefs", userId], next),
  });
  const test = useMutation({
    mutationFn: async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      if (!reg) throw new Error("Turn notifications on first.");
      await reg.showNotification("WONTCHANGE", { body: "Notifications are working on this device.", icon: "/icon-192.png" });
    },
  });

  const on = device.data === true;
  const p = prefs.data ?? DEFAULT_PREFS;
  const busy = turnOn.isPending || turnOff.isPending || setPref.isPending;
  const failure = turnOn.error ?? turnOff.error ?? setPref.error ?? test.error ?? prefs.error;
  const row = "flex items-center justify-between gap-4 py-3";
  return (
    <section aria-label="Notification settings" className="grid gap-1 text-sm">
      {support === "needs-install" && (
        <p className="rounded-lg border border-border p-3">On iPhone and iPad, notifications only work once WONTCHANGE is added to your Home Screen. Tap Share, then Add to Home Screen, and open WONTCHANGE from there.</p>
      )}
      {support === "unsupported" && <p className="rounded-lg border border-border p-3">This browser can't receive push notifications.</p>}
      {support === "ready" && (
        <div className={row}>
          <div>
            <p className="font-semibold">Push notifications on this device</p>
            <p className="text-xs text-muted-foreground">{permission === "denied" ? "Blocked in your browser or phone settings." : on ? "On" : "Off"}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Push notifications on this device"
            disabled={busy || device.isPending || permission === "denied"}
            onClick={() => (on ? turnOff.mutate() : turnOn.mutate())}
            className={`relative h-7 w-12 shrink-0 rounded-full border border-border transition-colors disabled:opacity-50 ${on ? "bg-primary" : "bg-muted"}`}
          >
            <span aria-hidden="true" className={`absolute top-0.5 size-5 rounded-full bg-background shadow transition-all ${on ? "left-6" : "left-0.5"}`} />
          </button>
        </div>
      )}
      <p className="pt-3 text-[11px] font-bold tracking-[0.2em] text-muted-foreground">NOTIFY ME ABOUT</p>
      {([["messages", "Messages", "When someone sends you a message. The text is never shown."], ["posts", "Posts and lives", "When someone you follow shares a post or goes live."]] as const).map(([key, title, hint]) => (
        <div key={key} className={row}>
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">{hint}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={p[key]}
            aria-label={title}
            disabled={busy || prefs.isPending}
            onClick={() => setPref.mutate({ ...p, [key]: !p[key] })}
            className={`relative h-7 w-12 shrink-0 rounded-full border border-border transition-colors disabled:opacity-50 ${p[key] ? "bg-primary" : "bg-muted"}`}
          >
            <span aria-hidden="true" className={`absolute top-0.5 size-5 rounded-full bg-background shadow transition-all ${p[key] ? "left-6" : "left-0.5"}`} />
          </button>
        </div>
      ))}
      {support === "ready" && on && (
        <button type="button" disabled={test.isPending} onClick={() => test.mutate()} className="mt-2 justify-self-start rounded-full border border-border px-4 py-2 text-xs font-bold tracking-wider disabled:opacity-50">SEND A TEST</button>
      )}
      {note && <p role="status" className="pt-2">{note}</p>}
      {failure && <p role="alert" className="pt-2">{failure.message}</p>}
    </section>
  );
}
