import { useSyncExternalStore } from "react";

/** The live you're in. It sits outside the pages, so looking around the app doesn't drop you. */
type Dock = { id: string | null; hosting: boolean; /** Goes up to open the same live again from scratch. */ turn: number };
const none: Dock = { id: null, hosting: false, turn: 0 };
let dock = none;
const watching = new Set<() => void>();
const set = (next: Dock) => { dock = next; watching.forEach((tell) => tell()); };

export const joinLive = (id: string) => { if (dock.id !== id) set({ id, hosting: false, turn: 0 }); };
export const reopenLive = () => { if (dock.id) set({ ...dock, hosting: false, turn: dock.turn + 1 }); };
export const leaveLive = () => { if (dock.id) set(none); };
export const setHosting = (id: string, hosting: boolean) => { if (dock.id === id && dock.hosting !== hosting) set({ ...dock, hosting }); };
export const inLive = () => dock.id !== null;
export const useLiveDock = () => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, () => dock, () => none);
