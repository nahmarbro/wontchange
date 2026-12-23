import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
import { currentSubscription, detect, registerDevice } from "@/components/NotificationSettings";

const KEY = "wc-alerts-card";
const closed = () => { try { return localStorage.getItem(KEY) === "closed"; } catch { return true; } };

/** One card at the top of the feed asking to turn on phone alerts. Once it's closed or answered, it stays away on this device. */
export function TurnOnAlerts() {
  const qc = useQueryClient();
  const [show, setShow] = useState<"ask" | "install" | null>(null);
  useEffect(() => {
    if (closed()) return;
    let on = true;
    const support = detect();
    if (support === "needs-install") setShow("install");
    // Already on, or already said no to the phone's own question: nothing to ask.
    else if (support === "ready" && Notification.permission !== "denied") void currentSubscription().then((sub) => { if (on && !sub) setShow("ask"); }, () => undefined);
    return () => { on = false; };
  }, []);
  const close = () => { setShow(null); try { localStorage.setItem(KEY, "closed"); } catch { /* It will ask again next time. */ } };
  const turnOn = useMutation({
    mutationFn: async () => {
      if ((await Notification.requestPermission()) !== "granted") return false;
      await registerDevice();
      return true;
    },
    onSuccess: (yes) => { if (yes) toast.success("Alerts are on."); void qc.invalidateQueries({ queryKey: ["push-device"] }); close(); },
    onError: () => { toast.error("Couldn't turn alerts on. Try again."); },
  });
  if (!show) return null;
  return (
    <section aria-label="Phone alerts" className="mt-8 flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="min-w-0 flex-1">
        <h2 className="font-bold">Know when your friends go live</h2>
        <p className="mt-1 text-sm text-muted-foreground">{show === "install" ? "On iPhone, tap Share, then Add to Home Screen. Open WONTCHANGE from there and turn alerts on." : "Get an alert for lives, messages and new posts. You can pick which ones in your settings."}</p>
        {show === "ask" && <button type="button" disabled={turnOn.isPending} onClick={() => turnOn.mutate()} className="mt-3 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">{turnOn.isPending ? "Turning on…" : "Turn on"}</button>}
      </div>
      <button type="button" aria-label="Close" onClick={close} className="grid size-9 shrink-0 place-items-center text-muted-foreground"><X aria-hidden className="size-5" /></button>
    </section>
  );
}
