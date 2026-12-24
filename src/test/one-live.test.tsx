import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), copy: null as string | null, role: "watching" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { supabaseUrl: "https://db.test", supabaseKey: "k", rpc: h.rpc, storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }) }) }, auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));
vi.mock("@/lib/live.functions", () => ({ finishReceiving: vi.fn(), openLiveSession: vi.fn(), receiveLiveTracks: vi.fn(), sendLiveTracks: vi.fn(), stopReceiving: vi.fn() }));
vi.mock("@/lib/live-mixer", () => ({ VoiceMixer: class { close() {} } }));
import { useLiveRoom } from "@/components/useLiveRoom";

const net = vi.fn(async () => ({}));
beforeEach(() => {
  vi.stubGlobal("fetch", net); net.mockClear(); h.copy = null;
  h.rpc.mockReset().mockImplementation(async (fn: string, args: { p_copy: string; p_claim?: boolean }) => {
    if (fn !== "wc70_beat") return { data: null, error: null };
    // What wc70_beat() in live-steady.sql does.
    if (args.p_claim) h.copy = args.p_copy;
    else if (h.copy !== args.p_copy) return { data: { over: "You opened this live somewhere else.", moved: true }, error: null };
    return { data: { voice: false, stage: [], me: { role: "watching", host: false }, allow: { share: true }, extras: { slow: 0, pinned: null, vote: null, copy: h.copy } }, error: null };
  });
});
afterEach(() => vi.unstubAllGlobals());

it("lets the last copy opened keep the live, and the older one goes without taking you out", async () => {
  const old = renderHook(() => useLiveRoom("live", "me"));
  await waitFor(() => expect(old.result.current.state).not.toBeNull());
  const fresh = renderHook(() => useLiveRoom("live", "me"));
  await waitFor(() => expect(fresh.result.current.state).not.toBeNull());
  act(() => old.result.current.refresh());
  await waitFor(() => expect(old.result.current.moved).toBe(true));
  old.unmount();
  expect(net).not.toHaveBeenCalled();
  act(() => fresh.result.current.refresh());
  await new Promise((r) => setTimeout(r, 300));
  expect(fresh.result.current.moved).toBe(false);
  // Really closing it still says goodbye.
  fresh.unmount();
  expect(net).toHaveBeenCalledTimes(1);
});

it("keeps your spot when you only look at another app, and says which copy is closing", async () => {
  const room = renderHook(() => useLiveRoom("live", "me"));
  await waitFor(() => expect(room.result.current.state).not.toBeNull());
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  expect(net).not.toHaveBeenCalled();
  hidden.mockRestore();
  room.unmount();
  const sent = JSON.parse((net.mock.calls as unknown as [string, { body: string }][])[0]![1].body);
  expect(sent).toEqual({ p_live: "live", p_gone: true, p_copy: h.copy });
});
it("checks in again when a check-in never answers", async () => {
  vi.useFakeTimers();
  try {
    let asks = 0;
    h.rpc.mockImplementation(() => { asks += 1; return new Promise(() => undefined); });
    const room = renderHook(() => useLiveRoom("live", "me"));
    expect(asks).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(8000 + 3000 + 50); });
    expect(asks).toBe(2);
    room.unmount();
  } finally { vi.useRealTimers(); }
});
