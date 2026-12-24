export type CallPeer = { id: string; username: string; avatar_url: string | null };
export type Ringing = { id: string; video: boolean; peer: CallPeer };
export type CallState = {
  status: "ringing" | "active"; caller: boolean; video: boolean; seconds: number | null;
  peer: CallPeer & { quiet: boolean; cam_off: boolean; /** Their app hasn't checked in for a while. */ away: boolean; /** Changes whenever they reconnect. */ key: string | null };
};
export type CallOver = { over: string; caller?: boolean; seconds?: number | null };
export type CallBeat = CallState | CallOver;

/** "3:07", or "1:02:45" for a long one. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}

/** What to say when a call is over. */
export function overText(o: CallOver) {
  if (o.over === "declined") return o.caller === false ? "Call declined" : "They can't talk right now";
  if (o.over === "missed") return "No answer";
  if (o.over === "cancelled") return "Call cancelled";
  if (o.over === "lost") return "The connection was lost";
  if (o.over === "limit") return "Calls are paused until next month";
  if (o.over === "moved") return "You're on this call somewhere else";
  return o.seconds ? `Call ended, ${clock(o.seconds)}` : "Call ended";
}
