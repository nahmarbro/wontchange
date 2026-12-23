import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: h.session } } }));
import { FRONT_DOOR, nobodyHere } from "@/lib/front-door";
import { dotAt, PolkaDots } from "@/components/PolkaDots";

const open = (pathname: string, keys: string[], hash = "", search = "") => {
  const replace = vi.fn(), storage = Object.fromEntries(keys.map((k) => [k, "x"]));
  new Function("location", "localStorage", FRONT_DOOR)({ pathname, hash, search, replace }, storage);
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
