import { useSyncExternalStore } from "react";
import type { CallPeer } from "./calls";

/** The call you're on. It sits outside the pages, so looking around the app doesn't hang up. */
export type OpenCall = { id: string; /** Which open copy of the app this is. */ copy: string; peer: CallPeer; outgoing: boolean; /** Your microphone and camera, already allowed. */ stream: MediaStream };
let call: OpenCall | null = null;
const watching = new Set<() => void>();
const set = (next: OpenCall | null) => { call = next; watching.forEach((tell) => tell()); };

export const openCall = (next: OpenCall) => set(next);
export const closeCall = (id: string) => { if (call?.id === id) set(null); };
export const onCall = () => call !== null;
export const useCallDock = () => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, () => call, () => null);
