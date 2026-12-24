import { useEffect, useState, useSyncExternalStore } from "react";

/** Goes in the caption of a Christmas post, so they all land on one page. */
export const CHRISTMAS_TAG = "wontchangechristmas";
export type ChristmasDay = "eve" | "day";

/** Which day it is where you are. Christmas 2026 only: everything puts itself away on the 26th and stays away. */
export function christmasOn(now: Date): ChristmasDay | null {
  if (now.getFullYear() !== 2026 || now.getMonth() !== 11) return null;
  return now.getDate() === 24 ? "eve" : now.getDate() === 25 ? "day" : null;
}

/** Hours, minutes and seconds left until midnight on this phone. */
export function untilMidnight(now: Date): [number, number, number] {
  const s = Math.max(0, Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
}

/** One gift on Christmas Eve, all of them on Christmas. */
export const canOpen = (day: ChristmasDay, opened: number[], gift: number) => opened.includes(gift) || day === "day" || opened.length === 0;

/** Empty until the page wakes up, so the server's clock never argues with the phone's. */
export function useChristmas() {
  const [day, setDay] = useState<ChristmasDay | null>(null);
  useEffect(() => {
    const look = () => setDay(christmasOn(new Date()));
    look();
    const t = setInterval(look, 1000);
    return () => clearInterval(t);
  }, []);
  return day;
}

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Private browsing: it just isn't remembered. */ } };

const giftsKey = () => `wc-christmas-gifts-${new Date().getFullYear()}`;
export const openedGifts = () => (read(giftsKey()) ?? "").split(",").filter(Boolean).map(Number).filter((n) => Number.isInteger(n));
export const saveGifts = (opened: number[]) => write(giftsKey(), opened.join(","));

/** True the first time it's asked after the app is opened. A refresh doesn't count as opening it again. */
export function justOpened() {
  try {
    if (sessionStorage.getItem("wc-christmas-hello")) return false;
    sessionStorage.setItem("wc-christmas-hello", "1");
  } catch { /* Private browsing: say hello every time. */ }
  return true;
}

// Snow and lights, on or off for this device.
let off: boolean | null = null;
const watching = new Set<() => void>();
export const setDecorations = (on: boolean) => { off = !on; write("wc-christmas-off", on ? "" : "1"); watching.forEach((tell) => tell()); };
export const useDecorations = () => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, () => !(off ??= read("wc-christmas-off") === "1"), () => false);
