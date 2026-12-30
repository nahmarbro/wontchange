import { afterEach, beforeEach, expect, it, vi } from "vitest";
type Any = Record<string, any>;
const h = vi.hoisted(() => ({ row: {} as Any, main: "main" as string | null, sound: null as string | null, saved: [] as Any[], net: [] as { path: string; body: Any }[], beat: 0, n: 0, asked: [] as [string, Any][] }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Any = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "me" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  rpc: async (fn: string, args: Any) => {
    if (fn === "wc70_session") return { data: h.main ? { session: h.main, voice: false, sound: h.sound } : null, error: null };
    if (fn === "wc70_sent") { h.row.sent = args.p_tracks; return { data: true, error: null }; }
    if (fn === "wc70_source") return { data: { session: "theirs", tracks: [{ mid: "0", name: "a", kind: "audio" }, { mid: "1", name: "v", kind: "video" }, { mid: "2", name: "s", kind: "screen", session: "phone" }] }, error: null };
    h.saved.push({ fn, args }); return { data: null, error: null };
  },
  from: () => {
    const end: Any = { eq: () => end, in: () => end, maybeSingle: async () => ({ data: structuredClone(h.row), error: null }), then: (f: (x: unknown) => void) => f({ error: null }) };
    return { select: () => end, update: () => { h.beat++; return end; } };
  },
} }));
vi.mock("@/lib/native", () => ({ canAppVoice: () => true, askVoice: async (act: string, more: Any = {}) => { h.asked.push([act, more]); return act === "Send" ? { sdp: SDP, mid: "0" } : act === "Offer" ? { sdp: SDP } : null; } }));
const SDP = "v=0 ".repeat(20), liveId = "33333333-3333-4333-8333-333333333333", personId = "44444444-4444-4444-8444-444444444444";
import { AppVoice, appLoud, watchAppTalking } from "@/lib/app-voice";
import { finishReceiving, openLiveVoice, receiveLiveTracks, sendLiveVoice, stopReceiving } from "@/lib/live.functions";
import { handleLiveVoice, ticketFor } from "@/lib/phone-share.server";
import { cut } from "@/lib/realtime.server";

beforeEach(() => {
  h.row = { sent: [{ mid: "0", name: "old", kind: "audio" }, { mid: "1", name: "cam", kind: "video" }] }; h.main = "main"; h.sound = null; h.saved = []; h.net = []; h.beat = 0; h.n = 0; h.asked = [];
  vi.stubEnv("REALTIME_APP_ID", "app"); vi.stubEnv("REALTIME_APP_SECRET", "shh");
  vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
    const path = decodeURIComponent(url.split("/apps/app/")[1]!), body = JSON.parse(init.body ?? "{}") as Any;
    h.net.push({ path, body });
    return { ok: true, status: 200, json: async () => path === "sessions/new" ? { sessionId: `sound-${++h.n}` } : { sessionDescription: { type: "offer", sdp: SDP }, tracks: body.tracks?.map((t: Any, i: number) => ({ mid: String(i + 4), trackName: t.trackName })) } };
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("sends the app's voice next to the camera, saved so a kick can cut it off", async () => {
  const { pass } = await openLiveVoice({ data: { liveId } });
  await sendLiveVoice({ data: { liveId, pass, sdp: SDP, mid: "0" } });
  expect(h.row.sent).toHaveLength(2);
  expect(h.row.sent[0]).toMatchObject({ mid: "sound-1~0", kind: "audio", session: "sound-1" });
  expect(h.row.sent[1].name).toBe("cam");
  h.net = [];
  await cut("main", h.row.sent.map((t: Any) => t.mid));
  expect(h.net.map((n) => [n.path, n.body.tracks])).toEqual([["sessions/sound-1/tracks/close", [{ mid: "0" }]], ["sessions/main/tracks/close", [{ mid: "1" }]]]);
});
it("splits sound and picture between the app and the page", async () => {
  const { pass } = await openLiveVoice({ data: { liveId } });
  const sound = await receiveLiveTracks({ data: { liveId, personId, pass } });
  expect(sound.tracks).toEqual([{ mid: "4", kind: "audio" }, { mid: "5", kind: "screen" }]);
  expect(h.net.at(-1)!.path).toBe("sessions/sound-1/tracks/new");
  expect(h.saved.at(-1)!.args.p_mids).toEqual(["sound-1~4", "sound-1~5"]);
  expect((await receiveLiveTracks({ data: { liveId, personId, picture: true } })).tracks).toEqual([{ mid: "4", kind: "video" }]);
  expect(h.net.at(-1)!.path).toBe("sessions/main/tracks/new");
  expect((await receiveLiveTracks({ data: { liveId, personId } })).tracks).toHaveLength(3);
  await finishReceiving({ data: { liveId, pass, sdp: SDP } });
  expect(h.net.at(-1)!.path).toBe("sessions/sound-1/renegotiate");
  await stopReceiving({ data: { liveId, pass, mids: ["4"] } });
  expect(h.net.at(-1)!.path).toBe("sessions/sound-1/tracks/close");
});
it("refuses passes that are made up, for something else, or from an older copy of the live", async () => {
  const { pass } = await openLiveVoice({ data: { liveId } });
  for (const bad of ["made-up.pass", await ticketFor("me", liveId)]) await expect(receiveLiveTracks({ data: { liveId, personId, pass: bad } })).rejects.toThrow();
  h.main = "newer";
  await expect(sendLiveVoice({ data: { liveId, pass, sdp: SDP, mid: "0" } })).rejects.toThrow();
});
it("goes on after the page connects again, as long as it's still the sound that counts", async () => {
  const { pass } = await openLiveVoice({ data: { liveId } });
  expect(h.saved.at(-1)).toEqual({ fn: "wc108_sound", args: { p_user: "me", p_live: liveId, p_session: "main", p_sound: "sound-1" } });
  h.main = "newer"; h.sound = "sound-1";
  expect((await receiveLiveTracks({ data: { liveId, personId, pass } })).tracks).toHaveLength(2);
  expect(await (await handleLiveVoice(new Request("https://x/api/live-voice", { method: "POST", body: JSON.stringify({ pass }) }))).json()).toEqual({ ok: true });
  h.sound = "sound-9";
  await expect(receiveLiveTracks({ data: { liveId, personId, pass } })).rejects.toThrow();
});
it("sends your voice once, however often it's asked to", async () => {
  const voice = new AppVoice(liveId, async () => undefined, vi.fn());
  await Promise.all([voice.send(), voice.send()]);
  expect(h.asked.filter(([a]) => a === "Send")).toHaveLength(1);
  expect(voice.sent).toBe(true); expect(voice.pass).toBeTruthy();
  voice.close();
});
it("keeps somebody in while the page sleeps, until they're out", async () => {
  const { pass } = await openLiveVoice({ data: { liveId } });
  const post = async (body: unknown) => (await handleLiveVoice(new Request("https://x/api/live-voice", { method: "POST", body: JSON.stringify(body) }))).json();
  expect(await post({ pass })).toEqual({ ok: true });
  expect(h.beat).toBe(1);
  h.main = null;
  expect(await post({ pass })).toHaveProperty("stop");
  expect(await post({ pass: "x.y" })).toHaveProperty("stop");
  expect(h.beat).toBe(1);
});
it("sets how loud somebody is before they're heard, and follows who talks", async () => {
  const lost = vi.fn(), level = vi.fn(), voice = new AppVoice(liveId, async () => undefined, lost);
  appLoud(personId, "audio", 0.3); watchAppTalking(personId, level);
  voice.want([{ id: personId, key: "k" }]);
  await vi.waitFor(() => expect(h.asked.some(([a]) => a === "Offer")).toBe(true));
  const at = h.asked.findIndex(([a]) => a === "Offer");
  expect(h.asked.slice(0, at)).toContainEqual(["Loud", { mid: "4", loud: 0.3 }]);
  // A shared screen stays silent until the page says it's showing.
  expect(h.asked.slice(0, at)).toContainEqual(["Loud", { mid: "5", loud: 0 }]);
  const hear = (window as unknown as { wcAppVoice: (n: Any) => void }).wcAppVoice;
  hear({ levels: { "4": 0.9 } });
  expect(level).toHaveBeenLastCalledWith(1);
  hear({ lost: true });
  expect(lost).toHaveBeenCalledOnce();
  voice.close();
  expect(h.asked.at(-1)![0]).toBe("Close");
});
