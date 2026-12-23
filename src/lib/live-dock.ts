import { useSyncExternalStore } from "react";

/** The live you're in. It sits outside the pages, so looking around the app doesn't drop you. */
type Dock = { id: string | null; hosting: boolean };
const none: Dock = { id: null, hosting: false };
let dock = none;
const watching = new Set<() => void>();
const set = (next: Dock) => { dock = next; watching.forEach((tell) => tell()); };

export const joinLive = (id: string) => { if (dock.id !== id) set({ id, hosting: false }); };
export const leaveLive = () => { if (dock.id) set(none); };
export const setHosting = (id: string, hosting: boolean) => { if (dock.id === id && dock.hosting !== hosting) set({ id, hosting }); };
export const useLiveDock = () => useSyncExternalStore((tell) => { watching.add(tell); return () => { watching.delete(tell); }; }, () => dock, () => none);
