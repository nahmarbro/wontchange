import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@lovable.dev/ai-gateway", () => ({ streamChatCompletion: vi.fn(async () => { throw new Error("no key"); }), GatewayError: class extends Error {} }));
const h = vi.hoisted(() => ({ rpc: vi.fn(), user: { id: "me" } as null | { id: string } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: h.user, ready: true }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { BlurCover, BlurSettings } from "@/components/BlurCover";
import { coverFor } from "@/lib/blur";
import { configureWorkersSafetyAI, moderate } from "@/lib/moderation.server";

const mine = (shown: object | null) => h.rpc.mockImplementation(async (name: string) => ({ data: name === "wc102_mine" ? shown : null, error: null }));
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const photo = (extra = {}) => <BlurCover post={{ blur: "revealing", media_type: "image", author: { id: "them" }, ...extra }}><img alt="the photo" src="x" /></BlurCover>;
const bare = () => { const img = screen.queryByAltText("the photo"); return !!img && !img.closest("[inert]"); };
beforeEach(() => { h.user = { id: "me" }; });
afterEach(() => { cleanup(); h.rpc.mockReset(); delete (window as any).webkit; configureWorkersSafetyAI(undefined); });

describe("the cover", () => {
  it("only ever opens for adults, by tapping or with the setting", () => {
    const adult = { adult: true, revealing: false, drugs: false };
    expect(coverFor("revealing", { adult: false, revealing: true, drugs: true })).toBe("shut");
    expect(coverFor("revealing", adult)).toBe("tap");
    expect(coverFor("drugs", adult)).toBe("tap");
    expect(coverFor("revealing", { ...adult, revealing: true })).toBe("open");
    // Inside the iPhone app, only the website can turn revealing ones on.
    expect(coverFor("revealing", adult, true)).toBe("site");
    expect(coverFor("drugs", adult, true)).toBe("tap");
    expect(coverFor("revealing", { ...adult, revealing: true }, true)).toBe("open");
  });
  it("blurs until it's tapped", async () => {
    mine({ adult: true, revealing: false, drugs: false }); show(photo());
    expect(bare()).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Show" }));
    expect(bare()).toBe(true);
  });
  it("shows it straight away once the setting is on, and always shows your own", async () => {
    mine({ adult: true, revealing: true, drugs: false }); show(photo());
    await waitFor(() => expect(bare()).toBe(true));
    cleanup(); mine(null); show(photo({ author: { id: "me" } }));
    expect(bare()).toBe(true);
  });
  it("doesn't send the picture to somebody signed out, or a video to anyone it's covered for", () => {
    h.user = null; mine(null); show(photo());
    expect(screen.queryByAltText("the photo")).toBeNull();
    cleanup(); h.user = { id: "me" }; show(photo({ media_type: "video" }));
    expect(screen.queryByAltText("the photo")).toBeNull();
  });
  it("leaves everything else alone", () => { show(photo({ blur: null })); expect(bare()).toBe(true); expect(h.rpc).not.toHaveBeenCalled(); });
});

it("saves the setting, and locks the revealing one inside the app", async () => {
  mine({ adult: true, revealing: false, drugs: true }); show(<BlurSettings userId="me" />);
  const revealing = screen.getByRole("switch", { name: "Show revealing photos" });
  await waitFor(() => expect(revealing).toBeEnabled());
  fireEvent.click(revealing);
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc102_show", { p_revealing: true, p_drugs: true }));
  cleanup(); (window as any).webkit = { messageHandlers: { wontchange: { postMessage: vi.fn() } } };
  show(<BlurSettings userId="me" />);
  await waitFor(() => expect(screen.getByRole("switch", { name: "Show drug-related photos" })).toBeEnabled());
  expect(screen.getByRole("switch", { name: "Show revealing photos" })).toBeDisabled();
});

describe("what the checker decides", () => {
  const says = (answer: object, canBlur = true) => {
    configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: JSON.stringify(answer) }) });
    return moderate("x", [{ kind: "image", url: "data:image/png;base64,AA==" }], { requireMediaReview: true, workersImageReview: true, canBlur });
  };
  it("lets blurred pictures into posts and nowhere else", async () => {
    for (const answer of [{ allowed: true, severity: "none", categories: [], blur: "revealing" }, { allowed: true, severity: "low", categories: ["sexual"], blur: "revealing" }]) {
      expect(await says(answer)).toMatchObject({ allowed: true, blur: "revealing" });
      expect(await says(answer, false)).toMatchObject({ allowed: false, needsReview: false });
    }
    expect(await says({ allowed: true, severity: "none", categories: [], blur: "drugs" }, false)).toMatchObject({ allowed: true });
  });
  it("never lets a blur excuse porn, anybody who may be a minor, or selling", async () => {
    for (const answer of [
      { allowed: false, severity: "low", categories: ["sexual"], blur: "revealing" }, { allowed: true, severity: "high", categories: ["sexual"], blur: "revealing" },
      { allowed: true, severity: "low", categories: ["sexual", "child_safety"], blur: "revealing" }, { allowed: true, severity: "low", categories: ["child_safety"], blur: "revealing" },
      { allowed: true, severity: "low", categories: ["sexual", "prostitution"], blur: "revealing" }, { allowed: false, severity: "low", categories: ["drug_sales"], blur: "drugs" },
    ]) { const v = await says(answer); expect(v.allowed).toBe(false); expect(v.blur).toBeUndefined(); }
  });
});
