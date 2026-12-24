import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rpc: vi.fn(), live: [] as (() => void)[], user: { id: "me" } as { id: string } | null,
  open: vi.fn(async () => ({ ok: true })), send: vi.fn(async () => ({ sdp: "" })),
  mediaSend: vi.fn(async () => undefined), want: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ history: { push: vi.fn() } }), useNavigate: () => vi.fn() }));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: h.user, ready: true }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: h.rpc,
  channel: () => { const c = { on: (_a: string, _b: unknown, tell: () => void) => { h.live.push(tell); return c; }, subscribe: () => c }; return c; },
  removeChannel: vi.fn(),
  auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
} }));
vi.mock("@/components/CallRoom", () => ({
  CallRoom: ({ call }: { call: { id: string } }) => <p>on call {call.id}</p>,
  IncomingCall: ({ ringing }: { ringing: { peer: { username: string } } }) => <p>{ringing.peer.username} is calling</p>,
}));
vi.mock("@/lib/live-media", () => ({
  LiveMedia: class { crowd() {} send = h.mediaSend; want = h.want; check() {} close() {} async replace() {} },
  within: <T,>(work: Promise<T>) => work,
}));
vi.mock("@/lib/calls.functions", () => ({ openCallSession: h.open, sendCallTracks: h.send, receiveCallTracks: vi.fn(), finishCallReceiving: vi.fn(), stopCallReceiving: vi.fn() }));
vi.mock("@/components/useLiveRoom", () => ({
  backCamera: () => false, blankVideo: vi.fn(), cameraOff: () => true, mic: () => ({}), openCamera: vi.fn(), openLens: vi.fn(), sendWhileClosing: vi.fn(),
  liveRpc: async (fn: string, args: unknown) => ((await h.rpc(fn, args)) as { data: unknown }).data,
}));
import { CallDock } from "@/components/CallDock";
import { useCall } from "@/components/useCall";
import { closeCall, openCall, type OpenCall } from "@/lib/call-dock";
import { clock, overText } from "@/lib/calls";

const track = (kind: string) => ({ kind, enabled: true, muted: false, readyState: "live", stop: vi.fn() });
const voice = track("audio"), picture = track("video");
class Stream { constructor(private all: unknown[] = []) {} getTracks() { return this.all as (typeof voice)[]; } getAudioTracks() { return this.getTracks().filter((t) => t.kind === "audio"); } getVideoTracks() { return this.getTracks().filter((t) => t.kind === "video"); } }
const peer = { id: "bo", username: "bo", avatar_url: null };
const call = () => ({ id: "c1", copy: "copy", peer, outgoing: true, stream: new Stream([voice, picture]) as unknown as MediaStream }) satisfies OpenCall;

beforeEach(() => {
  vi.stubGlobal("MediaStream", Stream);
  h.rpc.mockReset().mockResolvedValue({ data: null, error: null }); h.mediaSend.mockClear(); h.want.mockClear();
  h.live.length = 0; voice.stop.mockClear();
  act(() => closeCall("c1"));
});

it("rings when somebody calls, and stops when they give up", async () => {
  render(<CallDock />);
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc87_ringing"));
  h.rpc.mockResolvedValue({ data: { id: "c1", video: false, peer }, error: null });
  await act(async () => { h.live.forEach((tell) => tell()); });
  expect(await screen.findByText("bo is calling")).toBeInTheDocument();
  h.rpc.mockResolvedValue({ data: null, error: null });
  await act(async () => { h.live.forEach((tell) => tell()); });
  await waitFor(() => expect(screen.queryByText("bo is calling")).toBeNull());
});

it("shows nothing if calls aren't set up in the database yet", async () => {
  h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
  const page = render(<CallDock />);
  await waitFor(() => expect(h.rpc).toHaveBeenCalled());
  expect(page.container).toBeEmptyDOMElement();
});

it("keeps the call on screen until it's closed", async () => {
  render(<CallDock />);
  act(() => openCall(call()));
  expect(await screen.findByText("on call c1")).toBeInTheDocument();
  act(() => closeCall("c1"));
  expect(screen.queryByText("on call c1")).toBeNull();
});

it("sends nothing until the call is answered, and lets go of the microphone when it's over", async () => {
  const state = { status: "ringing", caller: true, video: false, seconds: null, peer: { ...peer, quiet: false, cam_off: true, away: false, key: null } };
  h.rpc.mockResolvedValue({ data: state, error: null });
  const open = call(), room = renderHook(() => useCall(open));
  await waitFor(() => expect(room.result.current.state?.status).toBe("ringing"));
  expect(h.mediaSend).not.toHaveBeenCalled();
  h.rpc.mockResolvedValue({ data: { ...state, status: "active", seconds: 0, peer: { ...state.peer, key: "k" } }, error: null });
  act(() => h.live.forEach((tell) => tell()));
  await waitFor(() => expect(h.mediaSend).toHaveBeenCalledTimes(1));
  expect(h.want).toHaveBeenCalledWith([{ id: "bo", key: "k" }]);
  h.rpc.mockResolvedValue({ data: { over: "hungup", seconds: 65 }, error: null });
  act(() => h.live.forEach((tell) => tell()));
  await waitFor(() => expect(room.result.current.over?.over).toBe("hungup"));
  expect(voice.stop).toHaveBeenCalled();
  room.unmount();
});

it("says how long a call was and why it ended", () => {
  expect([clock(7), clock(187), clock(3765)]).toEqual(["0:07", "3:07", "1:02:45"]);
  expect(overText({ over: "hungup", seconds: 65 })).toBe("Call ended, 1:05");
  expect(overText({ over: "declined", caller: true })).toBe("They can't talk right now");
  expect(overText({ over: "missed" })).toBe("No answer");
});
