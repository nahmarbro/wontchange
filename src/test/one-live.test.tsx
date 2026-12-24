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
  h.rpc.mockReset().mockImplementation(async (fn: string, args: { p_copy: string }) => {
    if (fn === "wc84_here") { h.copy = args.p_copy; return { data: null, error: null }; }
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
  window.dispatchEvent(new Event("visibilitychange"));
  expect(net).not.toHaveBeenCalled();
  act(() => fresh.result.current.refresh());
  await new Promise((r) => setTimeout(r, 300));
  expect(fresh.result.current.moved).toBe(false);
  // Really closing it still says goodbye.
  fresh.unmount();
  expect(net).toHaveBeenCalledTimes(1);
});
