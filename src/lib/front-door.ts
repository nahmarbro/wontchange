import { supabase } from "@/integrations/supabase/client";

/**
 * Runs before the page is drawn, so someone who isn't signed in never sees the feed flash by.
 * Computers start at the download page (public/download.html). Phones, the Home Screen app and a future
 * computer app start at the sign in page. The choice is kept in window.wcDoor for toDownloadPage().
 */
export const FRONT_DOOR = `var wcDoor="/auth";try{(function(u){if(!/Android|iP(hone|ad|od)|Mobi|Electron/i.test(u)&&!(/Mac/.test(u)&&navigator.maxTouchPoints>1)&&!matchMedia("(display-mode: standalone)").matches)wcDoor="/download.html"})(navigator.userAgent)}catch(e){}window.wcDoor=wcDoor;try{if(location.pathname==="/"&&!/(access_token|code|error)=/.test(location.hash+location.search)&&!Object.keys(localStorage).some(function(k){return/^sb-.*-auth-token$/.test(k)})){window.wcLeaving=1;location.replace(wcDoor)}}catch(e){}`;

/** Sends a computer to the download page, which isn't part of the React app. False means use the sign in page. */
export function toDownloadPage(go: (url: string) => void = (url) => window.location.replace(url)) {
  const door = (window as Window & { wcDoor?: string }).wcDoor;
  if (door !== "/download.html") return false;
  go(door);
  return true;
}

/** True only when we're sure nobody is signed in. A bad connection isn't proof, so it never locks anybody out. */
export async function nobodyHere() {
  const { data, error } = await supabase.auth.getSession();
  return !data.session && !error;
}
