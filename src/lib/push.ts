/** Helpers for browser push notifications. The server's public key is fetched when needed, never stored in code. */
export function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export type PushSupport = "ready" | "needs-install" | "unsupported";

/** iPhones and iPads only allow web push once the app was added to the Home Screen and is opened from there. */
export function pushSupport(env: { win: Partial<Window> & Record<string, unknown>; nav: Navigator & { standalone?: boolean } }): PushSupport {
  const { win, nav } = env;
  const iOS = /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
  const standalone = nav.standalone === true || (typeof win.matchMedia === "function" && win.matchMedia("(display-mode: standalone)").matches);
  const capable = "serviceWorker" in nav && "PushManager" in win && "Notification" in win;
  if (capable) return "ready";
  return iOS && !standalone ? "needs-install" : "unsupported";
}

export async function fetchPushPublicKey(baseUrl: string, fetcher: typeof fetch = fetch): Promise<string> {
  const response = await fetcher(`${baseUrl.replace(/\/+$/, "")}/functions/v1/push-notify?key=1`);
  if (!response.ok) throw new Error("Notifications aren't available right now.");
  const body = (await response.json()) as { publicKey?: string };
  if (!body.publicKey) throw new Error("Notifications aren't available right now.");
  return body.publicKey;
}
