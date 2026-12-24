import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: h.session } } }));
import { FRONT_DOOR, nobodyHere, toDownloadPage } from "@/lib/front-door";
import { dotAt, PolkaDots } from "@/components/PolkaDots";

const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148", maxTouchPoints: 5 };
const MAC = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", maxTouchPoints: 0 };
const WINDOWS = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0", maxTouchPoints: 10 };
const open = (pathname: string, keys: string[], hash = "", search = "", navigator = IPHONE, installed = false) => {
  const replace = vi.fn(), storage = Object.fromEntries(keys.map((k) => [k, "x"]));
  new Function("location", "localStorage", "navigator", "matchMedia", FRONT_DOOR)({ pathname, hash, search, replace }, storage, navigator, () => ({ matches: installed }));
  return replace.mock.calls[0]?.[0] as string | undefined;
};
it("sends people who aren't signed in from the front page to the sign in page, and nobody else", () => {
  expect(open("/", [])).toBe("/auth");
  expect(open("/", ["sb-abc-auth-token-code-verifier", "wc-install-dismissed"])).toBe("/auth");
  expect(open("/", ["sb-abc-auth-token"])).toBeUndefined();
  expect(open("/u/mar", [])).toBeUndefined();
  expect(open("/", [], "#access_token=abc")).toBeUndefined();
  expect(open("/", [], "", "?code=abc")).toBeUndefined();
});
it("sends computers to the download page, but not iPads, installed apps or signed in people", () => {
  expect(open("/", [], "", "", MAC)).toBe("/download.html");
  expect(open("/", [], "", "", WINDOWS)).toBe("/download.html");
  expect(open("/", [], "", "", { ...MAC, maxTouchPoints: 5 })).toBe("/auth");
  expect(open("/", [], "", "", MAC, true)).toBe("/auth");
  expect(open("/", [], "", "", { ...MAC, userAgent: `${MAC.userAgent} Electron/40.0` })).toBe("/auth");
  expect(open("/", ["sb-abc-auth-token"], "", "", MAC)).toBeUndefined();
  expect(open("/auth", [], "", "", MAC)).toBeUndefined();
});
it("uses the same choice when the app itself notices nobody is signed in", () => {
  const go = vi.fn();
  open("/auth", [], "", "", MAC);
  expect(toDownloadPage(go)).toBe(true);
  expect(go).toHaveBeenCalledWith("/download.html");
  open("/auth", []);
  expect(toDownloadPage(go)).toBe(false);
});
it("never takes a bad connection for being signed out", async () => {
  h.session.mockResolvedValueOnce({ data: { session: null }, error: null });
  expect(await nobodyHere()).toBe(true);
  h.session.mockResolvedValueOnce({ data: { session: null }, error: new Error("offline") });
  expect(await nobodyHere()).toBe(false);
  h.session.mockResolvedValueOnce({ data: { session: {} }, error: null });
  expect(await nobodyHere()).toBe(false);
});
it("pops the dot in front, with room for a finger", () => {
  const dot = (x: number, r = 20) => ({ x, y: 50, r, speed: 1, color: "#fff" });
  expect(dotAt([dot(50), dot(60)], 55, 50)).toBe(1);
  expect(dotAt([dot(50)], 78, 50)).toBe(0);
  expect(dotAt([dot(50)], 90, 50)).toBe(-1);
});
it("doesn't pop dots while somebody uses the form", () => {
  render(<><div data-dots-stop><button type="button">SIGN IN</button></div><PolkaDots /></>);
  act(() => { screen.getByRole("button").dispatchEvent(new Event("pointerdown", { bubbles: true })); });
  expect(screen.queryByText(/popped/)).toBeNull();
});
