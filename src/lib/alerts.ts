import { supabase } from "@/integrations/supabase/client";
import { currentSubscription, registerDevice } from "@/components/NotificationSettings";
import { askPhoneAlerts, inPhoneApp, phoneAlerts, testPhoneAlert } from "@/lib/native";

/** Alerts work through the phone in the iPhone app and through the browser everywhere else. Screens only use these. */
const phoneRpc = async (name: string, token: string) => {
  const { data, error } = await (supabase as any).rpc(name, { p_token: token });
  if (error) throw new Error(error.message);
  return data as unknown;
};
export async function alertsPermission(): Promise<NotificationPermission> {
  if (inPhoneApp()) return (await phoneAlerts()).permission;
  return typeof Notification === "undefined" ? "default" : Notification.permission;
}
export async function alertsOn(): Promise<boolean> {
  if (!inPhoneApp()) return Boolean(await currentSubscription());
  const { token } = await phoneAlerts();
  return !!token && (await phoneRpc("wc101_phone_is_on", token)) === true;
}
/** Asks if needed, then signs this device up. Returns what the person answered. */
export async function turnAlertsOn(): Promise<NotificationPermission> {
  if (!inPhoneApp()) {
    const said = await Notification.requestPermission();
    if (said === "granted") await registerDevice();
    return said;
  }
  const phone = await askPhoneAlerts();
  if (phone.permission === "granted") {
    if (!phone.token) throw new Error("Your phone couldn't connect to Apple's alerts. Try again in a minute.");
    await phoneRpc("wc101_phone_on", phone.token);
  }
  return phone.permission;
}
export async function turnAlertsOff(): Promise<void> {
  if (inPhoneApp()) {
    const { token } = await phoneAlerts();
    if (token) await phoneRpc("wc101_phone_off", token);
    return;
  }
  const sub = await currentSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  const r = await supabase.rpc("wc65_push_unsubscribe", { p_endpoint: endpoint });
  if (r.error) throw new Error(r.error.message);
}
export async function testAlert(): Promise<void> {
  if (inPhoneApp()) { await testPhoneAlert(); return; }
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg) throw new Error("Turn notifications on first.");
  await reg.showNotification("WONTCHANGE", { body: "Notifications are working on this device.", icon: "/icon-192.png" });
}
