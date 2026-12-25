import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { inPhoneApp } from "@/lib/native";

type BIPEvent = Event & { prompt: () => Promise<void> };

/** Offers "Add to Home Screen": a real install button on Android/desktop Chrome, instructions on iPhone. */
export function InstallPrompt() {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    if (standalone || inPhoneApp() || localStorage.getItem("wc-install-dismissed")) return;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    setHidden(false);
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (hidden || (!evt && !ios)) return null;
  const close = () => { localStorage.setItem("wc-install-dismissed", "1"); setHidden(true); };
  return (
    <div className="mt-6 grid max-w-md grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card p-4 text-xs">
      <div className="min-w-0">
        <p className="font-bold tracking-wider">GET THE APP</p>
        <p className="mt-1 text-muted-foreground">
          {ios ? "Tap the Share button, then “Add to Home Screen”." : "Add WONTCHANGE to your Home Screen."}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {evt && <button onClick={() => evt.prompt().then(close)} className="rounded-full bg-primary px-4 py-2 font-bold tracking-wider text-primary-foreground">INSTALL</button>}
        <button aria-label="Dismiss" onClick={close}><X className="size-4" /></button>
      </div>
    </div>
  );
}
