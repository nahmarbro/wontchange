import { expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: null, error: null })), moderate: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "me" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConnectionsEditor } from "@/components/Connections";
import { connectionUrl, parseHandle } from "@/lib/connections";
import { saveConnection } from "@/lib/connections.functions";
import { DEFAULT_PREFS, keyName, readPrefs } from "@/lib/live-prefs";

it("keeps only a person's page on the real site", () => {
  expect(parseHandle("instagram", "@Mar.Fits")).toBe("mar.fits");
  expect(parseHandle("instagram", "https://www.instagram.com/mar.fits/?igsh=abc")).toBe("mar.fits");
  expect(parseHandle("soundcloud", "soundcloud.com/mar-music")).toBe("mar-music");
  expect(parseHandle("spotify", "https://open.spotify.com/user/31abc?si=1")).toBe("user/31abc");
  expect(parseHandle("spotify", "https://open.spotify.com/intl-de/artist/0123456789012345678901")).toBe("artist/0123456789012345678901");
  for (const bad of ["https://instagram.com.evil.com/mar", "https://evil.com/instagram.com/mar", "https://instagram.com@evil.com/mar", "https://instagram.com/p/xyz", "javascript:alert(1)//x", "../x", "a b", ""]) expect(parseHandle("instagram", bad)).toBeNull();
  expect(parseHandle("soundcloud", "https://soundcloud.com/mar/song")).toBeNull();
  expect(parseHandle("spotify", "https://open.spotify.com/track/0123456789012345678901")).toBeNull();
  expect(connectionUrl({ service: "instagram", handle: "mar.fits" })).toBe("https://www.instagram.com/mar.fits");
});

it("checks a shown name before saving it, and removes a connection when the link is empty", async () => {
  h.moderate.mockResolvedValueOnce({ allowed: false, needsReview: false, categories: ["hate"], severity: "high", reason: "" });
  await expect(saveConnection({ data: { service: "instagram", link: "badname", audience: "friends" } })).rejects.toThrow();
  expect(h.rpc).not.toHaveBeenCalled();
  await saveConnection({ data: { service: "instagram", link: "", audience: "friends" } });
  expect(h.rpc).toHaveBeenCalledWith("wc74_connect", { p_user: "me", p_service: "instagram", p_handle: null, p_audience: "friends" });
});

it("ignores broken or strange saved voice settings", () => {
  expect(readPrefs("{oops")).toEqual(DEFAULT_PREFS);
  expect(readPrefs("null")).toEqual(DEFAULT_PREFS);
  const p = readPrefs(JSON.stringify({ micVolume: 900, speakerVolume: "loud", echo: false, mic: null, people: { a: 40, b: "x", c: -1 }, extra: 1 }));
  expect(p).toEqual({ ...DEFAULT_PREFS, micVolume: 200, echo: false, people: { a: 40 } });
  expect(keyName("KeyV")).toBe("V"); expect(keyName("ControlLeft")).toBe("Control Left");
});

it("shows each service's logo in settings", () => {
  const qc = new QueryClient();
  qc.setQueryData(["connections", "me", "me"], []);
  render(<QueryClientProvider client={qc}><ConnectionsEditor userId="me" /></QueryClientProvider>);
  for (const service of ["spotify", "soundcloud", "instagram"]) expect(screen.getByTestId(`logo-${service}`).querySelector("path")?.getAttribute("d")?.length).toBeGreaterThan(100);
});
