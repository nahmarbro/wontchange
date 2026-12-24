import { useEffect, useState, useSyncExternalStore } from "react";

/** Goes in the caption of a recap post, so they all land on one page. */
export const RECAP_TAG = "my2026";
export type NewYearDay = "eve" | "day";

/** Which day it is where you are. December 31, 2026 and January 1, 2027 only. */
export function newYearOn(now: Date): NewYearDay | null {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  return y === 2026 && m === 11 && d === 31 ? "eve" : y === 2027 && m === 0 && d === 1 ? "day" : null;
}

/** Whole seconds until 2027 on this phone. Below zero once it's here. */
export const secondsLeft = (now: Date) => Math.ceil((new Date(2027, 0, 1).getTime() - now.getTime()) / 1000);
export const clockParts = (s: number): [number, number, number] => { const n = Math.max(0, s); return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]; };

export type Moment = number | "2027" | null;
/** What fills the screen at midnight: 10 down to 1, then 2027 for eight seconds. */
export function midnightMoment(left: number): Moment {
  return left >= 1 && left <= 10 ? left : left <= 0 && left > -8 ? "2027" : null;
}

/** Empty until the page wakes up, so the server's clock never argues with the phone's. */
export function useNewYear() {
  const [day, setDay] = useState<NewYearDay | null>(null);
  useEffect(() => {
    const look = () => setDay(newYearOn(new Date()));
    look();
    const t = setInterval(look, 1000);
    return () => clearInterval(t);
  }, []);
  return day;
}

export function useMidnight() {
  const [moment, setMoment] = useState<Moment>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const look = () => {
      const left = secondsLeft(new Date());
      setMoment(midnightMoment(left));
      // Once a second is plenty until it's close. After it's over, stop looking.
      if (left > -10) t = setTimeout(look, left <= 12 ? 100 : 1000);
    };
    look();
    return () => clearTimeout(t);
  }, []);
  return moment;
}

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Private browsing: it just isn't remembered. */ } };

/** True the first time it's asked after the app is opened, so the fireworks don't repeat on every visit to the feed. */
export function firstLook() {
  try {
    if (sessionStorage.getItem("wc-new-year-seen")) return false;
    sessionStorage.setItem("wc-new-year-seen", "1");
  } catch { /* Private browsing: show them every time. */ }
  return true;
}

// Fireworks and the midnight countdown, on or off for this device.
let off: boolean | null = null;
const watching = new Set<() => void>();
export const setFireworks = (on: boolean) => { off = !on; write("wc-new-year-off", on ? "" : "1"); watching.forEach((tell) => tell()); };
export const useFireworks = () => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, () => !(off ??= read("wc-new-year-off") === "1"), () => false);
