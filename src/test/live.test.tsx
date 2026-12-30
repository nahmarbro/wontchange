import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ admin: vi.fn(), client: vi.fn(), moderate: vi.fn(), flag: vi.fn(), navigate: vi.fn(), sounds: vi.fn(async () => ({ verified: false, sounds: [] as unknown[] })) }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "11111111-1111-4111-8111-111111111111" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: h.admin, from: () => ({ insert: h.flag, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { host_id: "h", title: "t" } }) }) }) }) },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.client, storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn/${p}` } }) }) } } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/minds.functions", () => ({ getProfileMinds: vi.fn(), savePin: vi.fn() }));
vi.mock("@/lib/together.functions", () => ({ readTogether: async () => ({ json: "[]" }), saveTogether: vi.fn(), doTogether: vi.fn() }));
vi.mock("@/lib/custom-sounds.functions", () => ({ getMySounds: h.sounds, addMySound: vi.fn(), removeSound: vi.fn() }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, ...p }: { children: React.ReactNode }) => <a href="/" aria-label={(p as Record<string, string>)["aria-label"]}>{children}</a>, useNavigate: () => h.navigate }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { GoLive, LivePanel } from "@/components/Live";
import { LiveRoomView, type LiveActions } from "@/components/LiveRoomView";
import { PANEL, REPORT_REASONS, type LiveState } from "@/lib/live";
import { pictureFor } from "@/lib/live-media";
import { mayUseSound, shareOptions, tabOptions } from "@/lib/screen-share";
import { mic } from "@/components/useLiveRoom";
import { setLivePrefs } from "@/lib/live-prefs";
import { readFileSync } from "node:fs";
import { checkLivePicture, liveReady, openLiveSession, receiveLiveTracks, sendLiveTracks, startLive, startVote } from "@/lib/live.functions";

const liveId = "33333333-3333-4333-8333-333333333333", personId = "44444444-4444-4444-8444-444444444444";
const sdp = "v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
let answers: Record<string, unknown>;
const net = vi.fn();
const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body });
const ok = { allowed: true, needsReview: false, categories: [], severity: "none", reason: "" };
beforeEach(() => {
  vi.stubGlobal("MediaStream", class { constructor(private t: unknown[] = []) {} getAudioTracks() { return []; } getVideoTracks() { return []; } getTracks() { return this.t; } });
  vi.stubEnv("REALTIME_APP_ID", "app"); vi.stubEnv("REALTIME_APP_SECRET", "shh");
  vi.stubGlobal("fetch", net); net.mockReset(); h.flag.mockReset().mockResolvedValue({ error: null });
  h.moderate.mockReset().mockResolvedValue(ok); answers = {};
  h.admin.mockReset().mockImplementation(async (fn: string) => ({ data: fn in answers ? answers[fn] : null, error: null }));
  h.client.mockReset().mockImplementation(async (fn: string) => ({ data: answers[fn] ?? null, error: null }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

it("asks the database before opening a session, and never sends ids or the key to the browser", async () => {
  answers.wc70_can_watch = false;
  await expect(openLiveSession({ data: { liveId } })).rejects.toThrow("This live is over.");
  expect(net).not.toHaveBeenCalled();
  answers.wc70_can_watch = true; net.mockResolvedValue(reply({ sessionId: "secret-session" }));
  expect(await openLiveSession({ data: { liveId } })).toMatchObject({ ok: true });
  expect(net.mock.calls[0]![0]).toBe("https://rtc.live.cloudflare.com/v1/apps/app/sessions/new");
  expect(net.mock.calls[0]![1].headers.authorization).toBe("Bearer shh");
});

it("only lets people on camera send, keeps voice lives voice only, and cuts off anyone taken off while connecting", async () => {
  await expect(sendLiveTracks({ data: { liveId, sdp, tracks: [{ mid: "0", kind: "audio" }] } })).rejects.toThrow("You're not on camera.");
  answers.wc70_session = { session: "s", voice: true };
  await expect(sendLiveTracks({ data: { liveId, sdp, tracks: [{ mid: "0", kind: "video" }] } })).rejects.toThrow("voice only");
  await expect(sendLiveTracks({ data: { liveId, sdp: `${sdp}m=video 9 UDP/TLS/RTP/SAVPF 96\r\n`, tracks: [{ mid: "0", kind: "audio" }] } })).rejects.toThrow("voice only");
  expect(net).not.toHaveBeenCalled();
  net.mockResolvedValue(reply({ sessionDescription: { type: "answer", sdp: "answer" } }));
  answers.wc70_sent = false;
  await expect(sendLiveTracks({ data: { liveId, sdp, tracks: [{ mid: "0", kind: "audio" }] } })).rejects.toThrow("You're not on camera.");
  expect(net.mock.calls[1]![0]).toContain("tracks/close");
  expect(JSON.parse(net.mock.calls[1]![1].body)).toEqual({ tracks: [{ mid: "0" }], force: true });
  answers.wc70_sent = true;
  expect(await sendLiveTracks({ data: { liveId, sdp, tracks: [{ mid: "0", kind: "audio" }] } })).toEqual({ sdp: "answer" });
});

it("won't connect you to someone the database says you can't see", async () => {
  answers.wc70_session = { session: "mine", voice: false };
  await expect(receiveLiveTracks({ data: { liveId, personId } })).rejects.toThrow("They're not on camera.");
  expect(net).not.toHaveBeenCalled();
  answers.wc70_source = { session: "theirs", tracks: [{ mid: "0", name: "audio-x", kind: "audio" }] };
  net.mockResolvedValue(reply({ sessionDescription: { type: "offer", sdp: "offer" }, tracks: [{ mid: "7", trackName: "audio-x" }] }));
  const got = await receiveLiveTracks({ data: { liveId, personId } });
  expect(got).toEqual({ sdp: "offer", tracks: [{ mid: "7", kind: "audio" }] });
  expect(JSON.stringify(got)).not.toContain("theirs");
  net.mockResolvedValue(reply({ tracks: [{ errorCode: "nope" }] }));
  await expect(receiveLiveTracks({ data: { liveId, personId } })).rejects.toThrow("The live connection had a problem");
});

it("stops a public live when a picture breaks the rules, but not when the check couldn't run", async () => {
  const picture = "data:image/jpeg;base64,/9j/AAAA";
  answers.wc70_check_start = true; answers.wc70_cutoff = [{ session: "s", mids: ["0"] }]; net.mockResolvedValue(reply({}));
  h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, needsReview: true });
  await checkLivePicture({ data: { liveId, picture } });
  expect(h.admin).not.toHaveBeenCalledWith("wc70_check_done", expect.anything());
  h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, severity: "high", categories: ["sexual"] });
  await checkLivePicture({ data: { liveId, picture } });
  expect(h.admin).toHaveBeenCalledWith("wc70_check_done", { p_live: liveId, p_ok: false });
  expect(net.mock.calls[0]![0]).toContain("tracks/close");
  expect(h.flag).toHaveBeenCalled();
  await expect(checkLivePicture({ data: { liveId, picture: "data:text/html;base64,AAAA" } })).rejects.toThrow();
});

it("says live isn't set up when the keys are missing, and checks the title", async () => {
  h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, severity: "high", categories: ["hate"] });
  await expect(startLive({ data: { title: "bad", isPublic: false, voice: false, agreed: true } })).rejects.toThrow();
  vi.stubEnv("REALTIME_APP_SECRET", "");
  await expect(startLive({ data: { title: "hi", isPublic: false, voice: false, agreed: true } })).rejects.toThrow("Live isn't set up yet.");
  await expect(startLive({ data: { title: "hi", isPublic: false, voice: false, agreed: false as true } })).rejects.toThrow();
  expect(h.admin).not.toHaveBeenCalledWith("wc70_start", expect.anything());
});

it("leaves the feed alone if lives can't load, and keeps public locked until approved", async () => {
  h.client.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } });
  const row = wrap(<LivePanel userId="me" />);
  await waitFor(() => expect(h.client).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(row.container).toBeEmptyDOMElement();
  row.unmount();
  h.client.mockResolvedValue({ data: { can_public: false, on: true, lives: [] }, error: null });
  net.mockResolvedValue(reply({ sessionId: "x" }));
  wrap(<GoLive userId="me" />);
  expect(await screen.findByRole("button", { name: /^Public/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Live title"), { target: { value: "hi" } });
  expect(screen.getByText("GO LIVE")).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /won't show anyone/ }));
  expect(screen.getByText("GO LIVE")).toBeEnabled();
});

const state = (me: Partial<LiveState["me"]>, extra: Partial<LiveState> = {}): LiveState => ({
  title: "hang", is_public: false, voice: false, started_at: "", hearts: 0, check: false, watching: 3, chat: [], asking: null, people: null, allow: { ask: true, chat: true, share: true }, extras: { slow: 0, pinned: null, vote: null },
  me: { role: "watching", muted: false, host: false, staff: false, can_talk: true, ...me }, host: { id: "h", username: "nova", avatar_url: null },
  stage: [{ id: "p1", user_id: "h", username: "nova", avatar_url: null, muted: false, quiet: false, cam_off: false, screen: false, share_muted: false, share_off: false, kinds: ["audio", "video"], key: "k" }], ...extra,
});
const room = (s: LiveState, userId = "me", camOff = false, canShare = true, backCam = false, sharing = false, sound: "on" | "muted" | "none" = "none", mini = false) => {
  const act = Object.fromEntries(["leave", "end", "minimize", "expand", "stepUp", "ask", "setCamera", "startVote", "vote", "endVote", "pin", "slow", "movieNight", "helper", "answerInvite", "setShareSound", "setSharing", "share", "options", "stopAsking", "stepOff", "answer", "mute", "takeOff", "remove", "setQuiet", "playSound", "stopSound", "allowSounds", "flip", "heart", "say", "report"].map((k) => [k, vi.fn()])) as unknown as LiveActions;
  act.find = vi.fn(async () => [{ id: "x", username: "xan", avatar_url: null, invited: false }]); act.invite = vi.fn(async () => true); act.here = vi.fn(async () => []);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (small: boolean) => <QueryClientProvider client={client}><LiveRoomView mini={small} state={s} userId={userId} streams={{ p2: new MediaStream() }} sounds={{}} shareSound={sound} mine={null} quiet={false} camOff={camOff} backCam={backCam} sharing={sharing} canShare={canShare} homeScreenApp={false} trouble={null} busy={false} stageRef={createRef()} act={act} resolveAvatar={(p) => p} /></QueryClientProvider>;
  const shown = render(view(mini));
  return Object.assign(act, { resize: (small: boolean) => shown.rerender(view(small)) });
};

it("starts the picture again when you come back to the app", () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  try {
    room(state({}, { stage: [{ ...state({}).stage[0]!, id: "p2", screen: true }] }));
    const started = () => play.mock.contexts.filter((node) => (node as HTMLElement).tagName === "VIDEO").length, before = started();
    expect(before).toBeGreaterThan(0);
    seen.mockReturnValue("hidden"); fireEvent(document, new Event("visibilitychange"));
    expect(started()).toBe(before);
    seen.mockReturnValue("visible"); fireEvent(document, new Event("visibilitychange"));
    expect(started()).toBe(before + 1);
  } finally { play.mockRestore(); seen.mockRestore(); }
});

it("starts a picture the phone held back with a tap anywhere", async () => {
  const held = new DOMException("no", "NotAllowedError"), play = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(held);
  const still = vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockReturnValue(true);
  try {
    room(state({}, { stage: [{ ...state({}).stage[0]!, id: "p2" }] }));
    expect(await screen.findByText("Tap to see @nova")).toBeInTheDocument();
    play.mockResolvedValue(undefined);
    fireEvent.click(document.body);
    await waitFor(() => expect(screen.queryByText("Tap to see @nova")).toBeNull());
  } finally { play.mockRestore(); still.mockRestore(); }
});

it("asks for a tap when a picture just sits there, even if the phone never says why", () => {
  vi.useFakeTimers();
  const camera = { kind: "video" } as MediaStreamTrack, tracks = vi.spyOn(MediaStream.prototype, "getVideoTracks").mockReturnValue([camera]);
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise(() => undefined));
  const still = vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockReturnValue(true);
  try {
    room(state({}, { stage: [{ ...state({}).stage[0]!, id: "p2" }] }));
    expect(screen.queryByText("Tap to see @nova")).toBeNull();
    act(() => { vi.advanceTimersByTime(4100); });
    expect(screen.getByText("Tap to see @nova")).toBeInTheDocument();
    still.mockReturnValue(false);
    act(() => { vi.advanceTimersByTime(2100); });
    expect(screen.queryByText("Tap to see @nova")).toBeNull();
  } finally { tracks.mockRestore(); play.mockRestore(); still.mockRestore(); vi.useRealTimers(); }
});

it("gives people who can only watch no way to chat or join", () => {
  room(state({ can_talk: false }, { is_public: true }));
  expect(screen.queryByLabelText("Say something")).toBeNull();
  expect(screen.queryByText("Ask to join")).toBeNull();
  expect(screen.queryByText("People")).toBeNull();
  expect(screen.getByLabelText("Report this live")).toBeInTheDocument();
});

it("lets the host let people in, mute, and remove with a second tap", () => {
  const act = room(state({ host: true, role: "stage" }, {
    asking: [{ user_id: "d", username: "dex", avatar_url: null }], people: [{ user_id: "j", username: "juno" }],
    stage: [...state({}).stage, { id: "p2", user_id: "z", username: "zed", avatar_url: null, muted: false, quiet: false, cam_off: false, screen: false, share_muted: false, share_off: false, kinds: [], key: null }],
  }), "h");
  fireEvent.click(screen.getByText("1 wants to join"));
  fireEvent.click(screen.getByText("Let in"));
  expect(act.answer).toHaveBeenCalledWith("d", true);
  fireEvent.click(screen.getByText("Mute"));
  expect(act.mute).toHaveBeenCalledWith("z", true);
  fireEvent.click(screen.getAllByText("Remove")[1]!);
  expect(act.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Remove and block"));
  expect(act.remove).toHaveBeenCalledWith("j", true);
});

it("only says live is ready when Cloudflare accepts the keys, and never says what they are", async () => {
  // Later than any answer remembered from another test.
  vi.useFakeTimers({ now: Date.now() + 7_200_000 });
  try {
    vi.stubEnv("REALTIME_APP_SECRET", "");
    expect(await liveReady()).toEqual({ ready: false, status: "missing" });
    vi.stubEnv("REALTIME_APP_SECRET", "wrong"); vi.advanceTimersByTime(20_000);
    net.mockResolvedValue(reply({ errorCode: "unauthorized" }, false));
    expect(await liveReady()).toEqual({ ready: false, status: "refused" });
    vi.advanceTimersByTime(61_000); net.mockResolvedValue(reply({ sessionId: "x" }));
    expect(await liveReady()).toEqual({ ready: true, status: "ok" });
    const calls = net.mock.calls.length; await liveReady();
    expect(net.mock.calls.length).toBe(calls);
  } finally { vi.useRealTimers(); }
});

it("stops a live at once for the two most serious report buttons, and only those", () => {
  const stops = new RegExp(readFileSync("src/lib/live.sql", "utf8").match(/p_reason ~\* '([^']+)'/)![1]!, "i");
  expect(REPORT_REASONS.filter((r) => stops.test(r))).toEqual(["Someone looks under 18 and unsafe", "Nudity or sexual content"]);
});

it("lets anyone on the live turn their camera on or off, but not in a voice live", () => {
  const act = room(state({ host: true, role: "stage" }), "h", true);
  fireEvent.click(screen.getByLabelText("Turn camera on"));
  expect(act.setCamera).toHaveBeenCalledWith(true);
  expect(screen.queryByLabelText("Flip camera")).toBeNull();
  cleanup();
  const on = room(state({ host: true, role: "stage" }), "h");
  fireEvent.click(screen.getByLabelText("Turn camera off"));
  expect(on.setCamera).toHaveBeenCalledWith(false);
  cleanup();
  room(state({ host: true, role: "stage" }, { voice: true }), "h");
  expect(screen.queryByLabelText(/Turn camera/)).toBeNull();
});

it("lets people ask to join with their camera off", () => {
  const act = room(state({}));
  fireEvent.click(screen.getByText("Join with camera off"));
  expect(act.ask).toHaveBeenCalledWith(true);
});

it("gives the host a mute and a stop for somebody's shared screen", () => {
  const act = room(state({ host: true, role: "stage" }, {
    stage: [...state({}).stage, { id: "p2", user_id: "z", username: "zed", avatar_url: null, muted: false, quiet: false, cam_off: false, screen: true, share_muted: false, share_off: false, kinds: [], key: null }],
  }), "h");
  fireEvent.click(screen.getByText("People"));
  fireEvent.click(screen.getByText("Mute screen sound"));
  expect(act.share).toHaveBeenCalledWith("z", true, false);
  fireEvent.click(screen.getByText("Stop their screen share"));
  expect(act.share).toHaveBeenLastCalledWith("z", false, true);
});

it("keeps the host's settings away from everyone else, and says why phones can't share", () => {
  const host = room(state({ host: true, role: "stage" }), "h", false, false);
  fireEvent.click(screen.getByLabelText("Settings"));
  expect(screen.getByRole("switch", { name: "Share your screen" })).toBeDisabled();
  expect(screen.getByText(/Phones can't share/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Let people chat" }));
  expect(host.options).toHaveBeenCalledWith({ ask: true, chat: false, share: true });
  cleanup();
  room(state({}, { allow: { ask: false, chat: false, share: true } }));
  expect(screen.queryByText("Ask to join")).toBeNull();
  expect(screen.queryByLabelText("Say something")).toBeNull();
  fireEvent.click(screen.getByLabelText("Settings"));
  expect(screen.queryByRole("switch", { name: "Let people chat" })).toBeNull();
});

it("shows your selfie camera like a mirror, but not your back camera or other people", () => {
  const flipped = () => [...document.querySelectorAll("video")].map((v) => v.className.includes("-scale-x-100"));
  const two = { stage: [...state({}).stage, { ...state({}).stage[0]!, id: "p2", user_id: "z", username: "zed" }] };
  room(state({ host: true, role: "stage" }, two), "h");
  expect(flipped()).toEqual([true, false]);
  cleanup();
  room(state({ host: true, role: "stage" }, two), "h", false, true, true);
  expect(flipped()).toEqual([false, false]);
});

const vote = { id: "v", kind: "poll" as const, question: "Boots or sneakers?", options: ["Boots", "Sneakers"], by: "h", username: "nova", open: true, seconds: 200, mine: null, counts: [3, 1] };
it("checks a host's own poll, but not ready-made games, before anyone sees it", async () => {
  answers.wc70_can_talk = true;
  await startVote({ data: { liveId, ask: { kind: "game", game: "this-or-that", n: 0 } } });
  expect(h.moderate).not.toHaveBeenCalled();
  expect(h.admin).toHaveBeenCalledWith("wc71_start_vote", expect.objectContaining({ p_kind: "poll", p_options: ["Thrifted", "Brand new"] }));
  h.admin.mockClear(); h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, severity: "high", categories: ["hate"] });
  await expect(startVote({ data: { liveId, ask: { kind: "poll", question: "bad", options: ["a", "b"] } } })).rejects.toThrow();
  expect(h.admin).not.toHaveBeenCalledWith("wc71_start_vote", expect.anything());
});

it("hides poll results until you vote, and shows a fit score at the end", () => {
  const act = room(state({}, { extras: { slow: 0, pinned: null, vote } }));
  expect(screen.queryByText("75%")).toBeNull();
  fireEvent.click(screen.getByText("Boots"));
  expect(act.vote).toHaveBeenCalledWith("v", 0);
  cleanup();
  room(state({}, { extras: { slow: 0, pinned: null, vote: { ...vote, mine: 0 } } }));
  expect(screen.getByText("75%")).toBeInTheDocument();
  cleanup();
  room(state({}, { extras: { slow: 0, pinned: null, vote: { ...vote, kind: "fit", options: ["Goes hard", "Clean", "Almost there"], counts: [3, 1, 0], open: false } } }));
  expect(screen.getByText("9.5/10")).toBeInTheDocument();
});

it("lets only the host pin, and only people on the live start a fit check", () => {
  const chat = [{ id: "c1", user_id: "j", username: "juno", avatar_url: null, body: "hi" }];
  const act = room(state({ host: true, role: "stage" }, { chat }), "h");
  fireEvent.click(screen.getByLabelText("Pin juno's message"));
  expect(act.pin).toHaveBeenCalledWith("c1");
  cleanup();
  const guest = room(state({ role: "stage" }, { chat }));
  expect(screen.queryByLabelText("Pin juno's message")).toBeNull();
  fireEvent.click(screen.getByLabelText("Play"));
  expect(screen.queryByText("Start poll")).toBeNull();
  fireEvent.click(screen.getByText("Fit check"));
  expect(guest.startVote).toHaveBeenCalledWith({ kind: "fit" });
  cleanup();
  room(state({}, { chat }));
  expect(screen.queryByLabelText("Play")).toBeNull();
});

it("gives helpers mute and remove, but not blocking, screens, joining or the host's row", () => {
  const act = room(state({ helper: true }, {
    people: [{ user_id: "me", username: "me", helper: true }, { user_id: "h", username: "nova" }, { user_id: "j", username: "juno" }],
    stage: [...state({}).stage, { ...state({}).stage[0]!, id: "p2", user_id: "z", username: "zed", screen: true }],
  }));
  fireEvent.click(screen.getByText("People"));
  expect(screen.getAllByText("Mute")).toHaveLength(1);
  fireEvent.click(screen.getByText("Mute"));
  expect(act.mute).toHaveBeenCalledWith("z", true);
  expect(screen.queryByText("Make helper")).toBeNull();
  expect(screen.queryByText("Mute screen sound")).toBeNull();
  expect(screen.getAllByText("Remove")).toHaveLength(2);
  fireEvent.click(screen.getAllByText("Remove")[1]!);
  expect(screen.queryByText("Remove and block")).toBeNull();
  fireEvent.click(screen.getByText("Remove from live"));
  expect(act.remove).toHaveBeenCalledWith("j", false);
});

const shared = (extra: object = {}) => ({ stage: [...state({}).stage, { ...state({}).stage[0]!, id: "p2", user_id: "z", username: "zed", screen: true, ...extra }] });
it("lets anyone mute a shared screen just for themselves, and open it full screen", () => {
  room(state({}, shared()));
  const sound = () => document.querySelector<HTMLAudioElement>("audio[data-screen-sound]")!;
  const zed = [...document.querySelectorAll<HTMLAudioElement>("audio[data-screen-sound]")][1]!;
  expect(sound().muted).toBe(true); // nova isn't sharing
  expect(zed.muted).toBe(false);
  fireEvent.click(screen.getByLabelText("Mute this screen for you"));
  expect(zed.muted).toBe(true);
  fireEvent.click(screen.getByLabelText("Unmute this screen"));
  fireEvent.click(screen.getByLabelText("Full screen"));
  expect(document.querySelector(".wc-live-tile.fixed")).not.toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.querySelector(".wc-live-tile.fixed")).toBeNull();
});

it("keeps a screen the host muted silent for everyone", () => {
  room(state({}, shared({ share_muted: true })));
  expect([...document.querySelectorAll<HTMLAudioElement>("audio[data-screen-sound]")][1]!.muted).toBe(true);
  expect(screen.getByLabelText("The host muted this screen")).toBeDisabled();
});

it("tells the person sharing when their screen has no sound", () => {
  room(state({ host: true, role: "stage" }), "h", false, true, false, true, "none");
  expect(screen.getByText(/Your screen has no sound/)).toBeInTheDocument();
  cleanup();
  const act = room(state({ host: true, role: "stage" }), "h", false, true, false, true, "on");
  expect(screen.queryByText(/Your screen has no sound/)).toBeNull();
  fireEvent.click(screen.getByLabelText("Settings"));
  fireEvent.click(screen.getByRole("switch", { name: "Your screen's sound" }));
  expect(act.setShareSound).toHaveBeenCalledWith(false);
});

it("lets someone who's only watching invite people, and asks the host about strangers", async () => {
  const act = room(state({ can_talk: false }));
  fireEvent.click(screen.getByLabelText("Invite people"));
  fireEvent.click(await screen.findByText("Invite"));
  expect(act.invite).toHaveBeenCalledWith("x");
  expect(await screen.findByText("Invited")).toBeDisabled();
  cleanup();
  const host = room(state({ host: true, role: "stage" }, { asking: [], people: [], extras: { slow: 0, pinned: null, vote: null, invites: [{ user_id: "s", username: "sky", avatar_url: null, by: "dex" }] } }), "h");
  fireEvent.click(screen.getByText("1 wants to join"));
  expect(screen.getByText("invited by @dex")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Let @sky in"));
  expect(host.answerInvite).toHaveBeenCalledWith("s", true);
});

it("lets somebody who was invited go up without asking", () => {
  const act = room(state({}, { extras: { slow: 0, up: "dex", pinned: null, vote: null } }));
  expect(screen.queryByText("Ask to join")).toBeNull();
  expect(act.stepUp).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Go up with camera off"));
  expect(act.stepUp).toHaveBeenCalledWith(true);
  cleanup();
  room(state({ can_talk: false }, { extras: { slow: 0, up: "dex", pinned: null, vote: null } }));
  expect(screen.queryByText("Go up")).toBeNull();
});

it("shrinks to a small window without restarting anyone's sound or picture", () => {
  const act = room(state({ role: "stage" }, { stage: [...state({}).stage, { ...state({}).stage[0]!, id: "p2", user_id: "z", username: "zed" }] }));
  fireEvent.click(screen.getByLabelText("Look around the app"));
  expect(act.minimize).toHaveBeenCalled();
  const before = [...document.querySelectorAll("audio, video")];
  act.resize(true);
  expect([...document.querySelectorAll("audio, video")]).toEqual(before);
  expect(before.every((n) => n.isConnected)).toBe(true);
  expect(screen.queryByLabelText("Say something")).toBeNull();
  fireEvent.click(screen.getByLabelText("Mute yourself"));
  expect(act.setQuiet).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByLabelText("Back to the live"));
  expect(act.expand).toHaveBeenCalled();
});

it("asks a host before ending the live from the small window", () => {
  const act = room(state({ host: true, role: "stage" }), "h", false, true, false, false, "none", true);
  fireEvent.click(screen.getByLabelText("End live"));
  expect(act.end).not.toHaveBeenCalled();
  expect(act.leave).not.toHaveBeenCalled();
  act.resize(false);
  expect(screen.getByText("End this live?")).toBeInTheDocument();
});

it("plays soundboard sounds for people on the panel only, and stops when the host says so", () => {
  const act = room(state({ role: "stage" }));
  fireEvent.click(screen.getByLabelText("Soundboard"));
  fireEvent.click(screen.getByText("Air horn"));
  expect(act.playSound).toHaveBeenCalledWith("horn");
  fireEvent.click(screen.getByText("Boom"));
  expect(act.playSound).toHaveBeenCalledTimes(1);
  cleanup();
  const off = room(state({ role: "stage" }, { extras: { slow: 0, pinned: null, vote: null, sounds: false } }));
  fireEvent.click(screen.getByLabelText("Soundboard"));
  fireEvent.keyDown(window, { key: "1" });
  expect(off.playSound).not.toHaveBeenCalled();
  expect(screen.getByText("The host turned the soundboard off.")).toBeInTheDocument();
  cleanup();
  room(state({}));
  expect(screen.queryByLabelText("Soundboard")).toBeNull();
});

it("has voice and camera pages in settings, with a volume for each person", () => {
  room(state({ role: "stage" }));
  fireEvent.click(screen.getByLabelText("Settings"));
  fireEvent.click(screen.getByText("Voice"));
  fireEvent.change(screen.getByLabelText(/@nova/), { target: { value: "50" } });
  expect(document.querySelector("audio")!.volume).toBe(0.5);
  expect(screen.getByRole("switch", { name: "Push to talk" })).toBeInTheDocument();
  fireEvent.click(screen.getAllByText("Camera").at(-1)!);
  expect(screen.getByRole("switch", { name: "Mirror my camera" })).toBeInTheDocument();
});

it("gives phones the soundboard too", () => {
  vi.stubGlobal("navigator", Object.create(navigator, { userAgent: { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile Safari" } }));
  const act = room(state({ role: "stage" }));
  fireEvent.click(screen.getByLabelText("Soundboard"));
  fireEvent.click(screen.getByText("Boom"));
  expect(act.playSound).toHaveBeenCalledWith("boom");
});

it("shows your own sounds only if you're verified, and never one that's still waiting", async () => {
  room(state({ role: "stage" }));
  fireEvent.click(screen.getByLabelText("Soundboard"));
  expect(await screen.findByText("Your own sounds are for verified members.")).toBeInTheDocument();
  cleanup();
  h.sounds.mockResolvedValueOnce({ verified: true, sounds: [{ id: "a", name: "my laugh", waiting: false, url: "https://x/a" }, { id: "b", name: "not yet", waiting: true, url: "https://x/b" }] });
  const act = room(state({ role: "stage" }));
  fireEvent.click(screen.getByLabelText("Soundboard"));
  fireEvent.click(await screen.findByText("my laugh"));
  expect(act.playSound).toHaveBeenCalledWith({ id: "a", url: "https://x/a" });
  expect(screen.queryByText("not yet")).toBeNull();
});

it("glows in the color each person picked, and shows your own pick at once", async () => {
  const glows = () => [...document.querySelectorAll<HTMLElement>(".wc-live-tile")].map((t) => t.style.getPropertyValue("--glow"));
  answers.wc71_my_glow = null;
  room(state({ host: true, role: "stage" }, { stage: [...state({}).stage, { ...state({}).stage[0]!, id: "p2", user_id: "z", username: "zed" }], extras: { slow: 0, pinned: null, vote: null, glow: { z: "#22d3ff" } } }), "h");
  expect(glows()).toEqual(["", "#22d3ff"]);
  fireEvent.click(screen.getByLabelText("Settings"));
  fireEvent.click(screen.getByText("Voice"));
  await waitFor(() => expect(screen.getByLabelText("Pink")).toBeEnabled());
  fireEvent.click(screen.getByLabelText("Pink"));
  await waitFor(() => expect(glows()).toEqual(["#ff4f9a", "#22d3ff"]));
  await waitFor(() => expect(h.client).toHaveBeenCalledWith("wc71_set_glow", { p_color: "#ff4f9a" }));
});

it("mutes the voices but not the shared screen, only while something is shared", () => {
  const voices = () => [...document.querySelectorAll<HTMLAudioElement>("audio[data-voice]")].map((a) => a.muted);
  room(state({}, shared()));
  expect(voices()).toEqual([false, false]);
  fireEvent.click(screen.getByText("Mute voices"));
  expect(voices()).toEqual([true, true]);
  expect([...document.querySelectorAll<HTMLAudioElement>("audio[data-screen-sound]")][1]!.muted).toBe(false);
  fireEvent.click(screen.getByText("Unmute voices"));
  expect(voices()).toEqual([false, false]);
  cleanup();
  room(state({}));
  expect(screen.queryByText("Mute voices")).toBeNull();
});

it("never shares sound that has the live's own voices in it", () => {
  // A browser that can't leave them out only gets to share another tab's sound.
  expect(shareOptions(false, false)).toMatchObject({ systemAudio: "exclude", windowAudio: "exclude" });
  expect(mayUseSound("monitor", undefined, false)).toBe(false);
  expect(mayUseSound("window", undefined, false)).toBe(false);
  expect(mayUseSound("browser", undefined, false)).toBe(true);
  // It said it could, but didn't.
  expect(mayUseSound("monitor", false, true)).toBe(false);
  expect(mayUseSound("window", true, true)).toBe(true);
  // The mic takes echo out while sharing, even with that turned off in settings.
  localStorage.clear(); setLivePrefs({ echo: false });
  expect(mic()).toMatchObject({ echoCancellation: false });
  expect(mic(false, true)).toMatchObject({ echoCancellation: true });
  setLivePrefs({ echo: true });
});

it("dims everything but the movie while you watch, and brings the lights back when you move", () => {
  vi.useFakeTimers();
  try {
    const nova = state({}).stage[0]!, zed = { ...nova, id: "p2", user_id: "z", username: "zed" };
    const dimmed = () => document.querySelector("[data-dim]");
    const wait = () => act(() => { vi.advanceTimersByTime(4100); });
    // Movie night, but nobody is showing anything yet.
    room(state({}, { stage: [nova, zed], extras: { slow: 0, pinned: null, vote: null, movie: true } })); wait();
    expect(dimmed()).toBeNull();
    cleanup();
    room(state({}, { stage: [{ ...nova, screen: true }, zed], extras: { slow: 0, pinned: null, vote: null, movie: true } }));
    expect(dimmed()).toBeNull();
    wait();
    expect(dimmed()).not.toBeNull();
    expect([...document.querySelectorAll(".wc-live-tile")].map((t) => t.hasAttribute("data-lit"))).toEqual([true, false]);
    fireEvent.pointerMove(window);
    expect(dimmed()).toBeNull();
    // Not in the middle of writing something.
    fireEvent.change(screen.getByLabelText("Say something"), { target: { value: "lol" } }); wait();
    expect(dimmed()).toBeNull();
    cleanup();
    // An ordinary shared screen keeps the lights on.
    room(state({}, { stage: [{ ...nova, screen: true }, zed] })); wait();
    expect(dimmed()).toBeNull();
  } finally { vi.useRealTimers(); }
});

it("shares a VR headset's sound", () => {
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/39.2.0.0.56 Chrome/136.0.7103.177 VR Safari/537.36");
  try {
    expect(shareOptions(true)).toMatchObject({ systemAudio: "include", windowAudio: "system" });
    expect(shareOptions(true)).not.toHaveProperty("monitorTypeSurfaces");
    expect(mayUseSound("monitor")).toBe(true);
    expect(mayUseSound(undefined, false)).toBe(true);
    // An ordinary Linux computer still leaves it out.
    agent.mockReturnValue("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36");
    expect(mayUseSound("monitor")).toBe(false);
  } finally { agent.mockRestore(); }
});

it("shares just one tab", () => {
  const live = room(state({ host: true, role: "stage" }), "h");
  fireEvent.click(screen.getByLabelText("Share your screen"));
  fireEvent.click(screen.getByText("Just one tab"));
  expect(live.setSharing).toHaveBeenCalledWith(true, true, true);
  expect(tabOptions()).toMatchObject({ video: { displaySurface: "browser" }, systemAudio: "exclude", windowAudio: "exclude", monitorTypeSurfaces: "exclude" });
});

it("offers movie mode, with the sound of a tab, a window or a whole screen", () => {
  const act = room(state({ host: true, role: "stage" }), "h");
  fireEvent.click(screen.getByLabelText("Share your screen"));
  expect(act.setSharing).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Movie mode"));
  expect(act.setSharing).toHaveBeenCalledWith(true, true);
  // A movie playing in an app or on a whole screen keeps its sound, where the live's voices can be left out of it.
  expect(shareOptions(true, true)).toMatchObject({ systemAudio: "include", windowAudio: "system", audio: { restrictOwnAudio: true } });
  expect(shareOptions(true, true)).not.toHaveProperty("monitorTypeSurfaces");
  expect(shareOptions(true, false)).toMatchObject({ systemAudio: "exclude", windowAudio: "exclude", monitorTypeSurfaces: "exclude" });
  expect(shareOptions(false, true)).toMatchObject({ systemAudio: "include", windowAudio: "system", audio: { restrictOwnAudio: true } });
  expect(mayUseSound("monitor")).toBe(false);
  expect(mayUseSound("browser")).toBe(true);
  expect(mayUseSound("monitor", undefined, true)).toBe(true);
  cleanup();
  const on = room(state({ host: true, role: "stage" }), "h", false, true, false, true, "on");
  fireEvent.click(screen.getByLabelText("Stop sharing your screen"));
  expect(on.setSharing).toHaveBeenCalledWith(false);
});

it("fits 19 people, and hears everyone even when the small window only shows a few", () => {
  const many = Array.from({ length: PANEL }, (_, i) => ({ ...state({}).stage[0]!, id: `p${i}`, user_id: `u${i}`, username: `n${i}` }));
  const act = room(state({}, { stage: many }));
  expect(document.querySelectorAll(".wc-live-tile")).toHaveLength(19);
  act.resize(true);
  expect([...document.querySelectorAll(".wc-live-tile")].filter((t) => !t.classList.contains("hidden"))).toHaveLength(4);
  expect(document.querySelectorAll("audio[data-voice]")).toHaveLength(19);
});

it("sends smaller pictures as the panel fills, so a big one costs about the same to watch", () => {
  const total = (n: number) => n * pictureFor(n).maxBitrate;
  for (const n of [9, 19]) expect(total(n)).toBeLessThanOrEqual(total(4) * 1.2);
  const sql = readFileSync("src/lib/live.sql", "utf8") + readFileSync("src/lib/together.sql", "utf8");
  expect(sql.match(/>= 19 then raise exception 'The panel is full/g)).toHaveLength(2);
  expect(PANEL).toBe(19);
});

it("opens a movie night with curtains once, and lets you skip them", () => {
  const act = room(state({}, { extras: { slow: 0, pinned: null, vote: null, movie: true } }));
  fireEvent.click(screen.getByLabelText("Skip the curtains"));
  expect(screen.queryByLabelText("Skip the curtains")).toBeNull();
  act.resize(true); act.resize(false);
  expect(screen.getAllByText("hang")).toHaveLength(1);
});

it("shows every live in order, and gives only the owner a pin, only on their own", async () => {
  const live = (id: string, extra = {}) => ({ id, title: `t${id}`, is_public: false, voice: false, mine: false, username: `u${id}`, avatar_url: null, reports: 0, watching: 2, pinned: false, movie: false, ...extra });
  h.client.mockResolvedValue({ data: { can_public: false, on: true, can_pin: true, lives: [live("1", { mine: true }), live("2")] }, error: null });
  const panel = wrap(<LivePanel userId="me" />);
  expect(await screen.findAllByRole("article")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Pin to top" }));
  await waitFor(() => expect(h.client).toHaveBeenCalledWith("wc70_pin_live", { p_live: "1", p_on: true }));
  panel.unmount();
  h.client.mockResolvedValue({ data: { can_public: false, on: true, can_pin: false, lives: [live("3", { mine: true })] }, error: null });
  wrap(<LivePanel userId="you" />);
  expect(await screen.findByText("t3")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Pin/ })).toBeNull();
});

it("makes one person big when you tap them, and puts everyone back on a second tap", () => {
  const two = ["a", "b"].map((id) => ({ ...state({}).stage[0]!, id, user_id: `u-${id}`, username: id }));
  room(state({}, { stage: two }));
  fireEvent.click(screen.getByLabelText("Make @b big"));
  const tiles = [...document.querySelectorAll(".wc-live-tile")];
  expect(tiles[1]!.className).toContain("order-first");
  expect(document.querySelectorAll("audio[data-voice]")).toHaveLength(2);
  fireEvent.click(screen.getByLabelText("Back to everyone"));
  expect(tiles[1]!.className).not.toContain("order-first");
});

it("lets the host leave without ending it, and offers people their spot back when they reopen the app", () => {
  const act = room(state({ host: true, role: "stage" }), "h");
  fireEvent.click(screen.getByLabelText("End live"));
  fireEvent.click(screen.getByRole("button", { name: "Just leave" }));
  expect(act.leave).toHaveBeenCalled();
  expect(act.end).not.toHaveBeenCalled();
  cleanup();
  const back = room(state({}, { extras: { slow: 0, pinned: null, vote: null, up: "nova", back: true } }));
  expect(screen.getByText("Welcome back. Your spot is still here.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Go up with camera off" }));
  expect(back.stepUp).toHaveBeenCalledWith(true);
});

it("gives the owner the host's controls in somebody else's live, and tells everybody they're there", () => {
  room(state({ owner: true, staff: true }, { asking: [{ user_id: "w", username: "wendy", avatar_url: null }], people: [], extras: { slow: 0, pinned: null, vote: null, up: "nova", bosses: [{ id: "me", username: "mar" }] } }), "mar");
  expect(screen.getByText("You can go up any time.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "End live" })).toBeInTheDocument();
  fireEvent.click(screen.getByText("1 wants to join"));
  expect(screen.getByRole("button", { name: "Let in" })).toBeInTheDocument();
  cleanup();
  room(state({}, { extras: { slow: 0, pinned: null, vote: null, bosses: [{ id: "m", username: "mar" }] } }));
  expect(screen.getByText(/runs Wontchange, is here/)).toBeInTheDocument();
  expect(screen.queryByText("End live")).toBeNull();
});

it("lets the owner take out the host, who nobody else can", () => {
  const act = room(state({ owner: true, staff: true }, { people: [] }), "mar");
  fireEvent.click(screen.getByText("People"));
  expect(screen.queryByText("Take off")).toBeNull();
  fireEvent.click(screen.getByText("Remove"));
  expect(screen.getByText(/The live keeps going without them/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Remove from live"));
  expect(act.remove).toHaveBeenCalledWith("h", false);
});

it("plays a co-owner's entrance with their own name when they come in, but not when they were already here", async () => {
  const jaedn = { id: "c", username: "change", top: false, called: "jaedn", auto_pin: true, entrance: true, glow: true, name: true, tag: "CO-OWNER", profile: true, colors: ["#111111", "#222222", "#333333"], dots: [], post: null };
  answers.wc82_looks = [jaedn];
  const now = state({}, { extras: { slow: 0, pinned: null, vote: null, bosses: [] } });
  const view = room(now);
  now.extras = { ...now.extras, bosses: [{ id: "c", username: "change" }] };
  view.resize(false);
  expect(await screen.findByText("jaedn")).toBeInTheDocument();
  expect(screen.getByText("is here")).toBeInTheDocument();
  expect(screen.getByText(/helps run Wontchange, is here/)).toBeInTheDocument();
  cleanup();
  room(now);
  expect(await screen.findByText(/helps run Wontchange, is here/)).toBeInTheDocument();
  expect(screen.queryByText("jaedn")).toBeNull();
});

it("plays a tagged member's entrance when they go up, only if the owner gave them one", async () => {
  const look = { username: "x", tag: "DJ", colors: ["#111111", "#222222", "#333333"], name: true, profile: false, glow: false, own_colors: false, own_words: false };
  answers.wc93_list = [{ ...look, id: "yes", username: "yes", entrance: true }, { ...look, id: "no", username: "no", entrance: false }];
  const now = state({}, { extras: { slow: 0, pinned: null, vote: null, bosses: [] } });
  const view = room(now), up = now.stage[0]!;
  now.stage = [...now.stage, { ...up, id: "s-no", user_id: "no", username: "no" }, { ...up, id: "s-yes", user_id: "yes", username: "yes" }];
  view.resize(false);
  expect(await screen.findByText("@yes")).toBeInTheDocument();
  expect(screen.queryByText("@no")).toBeNull();
});
