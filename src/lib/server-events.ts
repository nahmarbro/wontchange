import type { ServerPerson } from "@/lib/servers";

export type ServerEvent = {
  id: string; title: string; kind: "live" | "party"; song: string | null; starts_at: string; host: ServerPerson;
  /** How many people want a reminder. */ going: number; joined: boolean; mine: boolean; can_cancel: boolean;
};
export const EVENT_KIND = { live: "Live", party: "Listening party" } as const;
export const started = (e: Pick<ServerEvent, "starts_at">, now = Date.now()) => Date.parse(e.starts_at) <= now;
