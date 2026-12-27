import { beforeEach, expect, it, vi } from "vitest";
type Any = Record<string, any>;
const h = vi.hoisted(() => ({ row: {} as Any, session: null as Any | null, cuts: [] as unknown[], updates: [] as Any[], made: 0 }));
vi.mock("@/lib/realtime.server", () => ({
  NOT_READY: "not ready", TROUBLE: "trouble", keys: async () => ({ id: "app", secret: "shh" }), inSession: (s: string, a: string) => `sessions/${s}/${a}`,
  cut: async (s: string, mids: string[]) => { h.cuts.push([s, mids]); },
  cloudflare: async (_m: string, path: string) => (path === "sessions/new" ? { sessionId: `share-${++h.made}` } : { sessionDescription: { type: "answer", sdp: "the answer" } }),
  rpc: async (fn: string, args: Any) => { if (fn === "wc70_session") return h.session; if (fn === "wc70_sent") { h.row.sent = args.p_tracks; return true; } throw new Error(fn); },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({
  select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(h.row), error: null }) }) }) }),
  update: (v: Any) => { h.updates.push(v); Object.assign(h.row, v); const end: Any = { eq: () => end, then: (f: (x: unknown) => void) => f({ error: null }) }; return end; },
}) } }));
import { handlePhoneShare, ticketFor, withoutShare, withShare } from "@/lib/phone-share.server";

const CAMERA = [{ mid: "0", name: "audio-1", kind: "audio" }, { mid: "1", name: "video-1", kind: "video" }];
const SDP = "v=0 ".repeat(20);
const post = async (body: unknown) => (await handlePhoneShare(new Request("https://x/api/phone-share", { method: "POST", body: JSON.stringify(body) }))).json() as Promise<Any>;
const begin = async () => post({ act: "start", ticket: await ticketFor("me", "live"), sdp: SDP, mid: "0" });
beforeEach(() => {
  h.row = { session_id: "main", sent: structuredClone(CAMERA), share_off: false, screen: false, beat_at: new Date().toISOString(), live: { allow_share: true, host_id: "host" } };
  h.session = { session: "main", voice: false }; h.cuts = []; h.updates = []; h.made = 0;
});

it("stands the screen in for the camera, and puts the camera back", () => {
  const on = withShare(CAMERA, { session: "s", name: "phone" })!;
  expect(on[0]).toEqual(CAMERA[0]);
  expect(on[1]).toEqual({ mid: "1", name: "phone", kind: "video", session: "s", was: { mid: "1", name: "video-1" } });
  expect(withShare(on, { session: "s2", name: "again" })![1]!.was).toEqual({ mid: "1", name: "video-1" });
  expect(withoutShare(on, "s")).toEqual(CAMERA);
  expect(withoutShare(on, "other")).toEqual(on);
  expect(withShare([], { session: "s", name: "phone" })).toBeNull();
});
it("starts, keeps going, and gives the camera back at the end", async () => {
  const started = await begin();
  expect(started.sdp).toBe("the answer");
  expect(h.row.sent[1].session).toBe("share-1");
  expect(await post({ act: "on", token: started.token })).toEqual({ ok: true });
  expect(await post({ act: "off", token: started.token })).toEqual({ ok: true });
  expect(h.row.sent).toEqual(CAMERA);
  expect(h.row.screen).toBe(false);
  expect(h.cuts).toContainEqual(["share-1", ["0"]]);
});
it("goes back in after the camera reconnects, and keeps somebody in while their app sleeps", async () => {
  const { token } = await begin();
  h.row.sent = structuredClone(CAMERA); h.row.beat_at = new Date(Date.now() - 12_000).toISOString();
  await post({ act: "on", token });
  expect(h.row.sent[1].session).toBe("share-1");
  expect(Date.now() - Date.parse(h.row.beat_at)).toBeLessThan(2000);
});
it("stops when the host says so, when they step off, or when they share again", async () => {
  const { token } = await begin();
  h.row.share_off = true;
  expect((await post({ act: "on", token })).stop).toContain("host");
  expect(h.row.sent).toEqual(CAMERA);
  h.row.share_off = false;
  const second = await begin();
  const third = await begin();
  expect((await post({ act: "on", token: second.token })).stop).toContain("somewhere else");
  h.session = null;
  expect((await post({ act: "on", token: third.token })).stop).toContain("not up");
});
it("turns away made-up, changed and mixed-up passes", async () => {
  const ticket = await ticketFor("me", "live"), { token } = await begin();
  const forged = `${btoa(JSON.stringify({ v: "ticket", live: "live", user: "someone", until: Date.now() + 1e6 })).replace(/=+$/, "")}.${ticket.split(".")[1]}`;
  for (const bad of ["", "x.y", forged, token, null]) expect((await post({ act: "start", ticket: bad, sdp: SDP, mid: "0" })).stop).toContain("Open the live");
  expect((await post({ act: "on", token: ticket })).stop).toBeTruthy();
  h.row.live.allow_share = false;
  expect((await begin()).stop).toContain("host");
});
it("sends the phone's sound on its own line, and takes it away at the end", async () => {
  const start = async () => post({ act: "start", ticket: await ticketFor("me", "live"), sdp: SDP, mid: "0", sound: "1" });
  const { token } = await start();
  expect(h.row.sent).toHaveLength(3);
  expect(h.row.sent[0]).toEqual(CAMERA[0]);
  expect(h.row.sent[2]).toMatchObject({ mid: "1", kind: "screen", session: "share-1" });
  await post({ act: "on", token });
  expect(h.row.sent).toHaveLength(3);
  // The camera reconnected and replaced the list.
  h.row.sent = structuredClone(CAMERA);
  await post({ act: "on", token });
  expect(h.row.sent[2].kind).toBe("screen");
  const again = await start();
  expect(h.row.sent.filter((t: Any) => t.kind === "screen")).toHaveLength(1);
  expect(h.cuts).toContainEqual(["share-1", ["0", "1"]]);
  await post({ act: "off", token: again.token });
  expect(h.row.sent).toEqual(CAMERA);
  expect(h.cuts).toContainEqual(["share-2", ["0", "1"]]);
  for (const bad of ["0", "a b", 5]) expect((await post({ act: "start", ticket: await ticketFor("me", "live"), sdp: SDP, mid: "0", sound: bad })).stop).toBe("trouble");
});
