/** The iPhone app (ios/) is a window onto this site. These are the few things it lets a page ask the phone for. */
type Bridge = { postMessage(message: Record<string, unknown>): Promise<unknown> };
const bridge = (): Bridge | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { webkit?: { messageHandlers?: { wontchange?: Bridge } } }).webkit?.messageHandlers?.wontchange;

export const inPhoneApp = () => !!bridge();
export type PhoneAlerts = { permission: NotificationPermission; /** This phone's address for alerts, once they're allowed. */ token: string | null };

async function ask<T>(act: string, more: Record<string, unknown> = {}): Promise<T> {
  const phone = bridge();
  if (!phone) throw new Error("This only works in the iPhone app.");
  try { return (await phone.postMessage({ act, ...more })) as T; }
  catch (e) { throw new Error(e instanceof Error && e.message ? e.message : typeof e === "string" ? e : "Your phone couldn't do that. Try again."); }
}
/** Reads where things stand, without asking the person anything. */
export const phoneAlerts = () => ask<PhoneAlerts>("alerts");
/** Shows the phone's own question if it hasn't been answered yet. */
export const askPhoneAlerts = () => ask<PhoneAlerts>("askAlerts");
export const testPhoneAlert = () => ask<null>("testAlert");
export const buzz = () => { if (inPhoneApp()) void ask("buzz").catch(() => undefined); };

/** Newer versions of the iPhone app can send the phone's whole screen to a live. */
export const canPhoneShare = () => inPhoneApp() && Number(/WontchangeApp\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 2;
/** Opens Apple's own "Start Broadcast" sheet. The person still has to tap it. */
export const startPhoneShare = (ticket: string) => ask<null>("share", { ticket });
export const stopPhoneShare = () => ask<null>("stopShare");
/** Version 4 sends the phone's sound along with its screen. */
export const phoneSendsSound = () => canPhoneShare() && Number(/WontchangeApp\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 4;
/** Version 5 can run a live's sound itself. */
export const canAppVoice = () => inPhoneApp() && Number(/WontchangeApp\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 5;
export const askVoice = <T = null>(act: "Allow" | "Open" | "Send" | "Answer" | "Offer" | "Loud" | "Mic" | "Close", more: Record<string, unknown> = {}) => ask<T>(`voice${act}`, more);
export const setPhoneSound = (on: boolean) => ask<null>("shareSound", { on });
export const phoneSharing = () => ask<boolean>("sharing");
