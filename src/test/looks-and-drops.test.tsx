import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), drop: vi.fn(), post: vi.fn(), server: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/lib/avatar-transparency", () => ({ detectAvatarCutout: async () => false }));
vi.mock("@/components/wontchange-v63-badges", () => ({ CustomVerificationBadge: () => null }));
vi.mock("@/lib/daily-drop.functions", () => ({ getDrop: h.drop, postDrop: h.post, removeDrop: vi.fn() }));
vi.mock("@/lib/posts.functions", () => ({ reportContent: vi.fn() }));
vi.mock("@/components/useTogether", () => ({ shrink: async (f: File) => f, upload: async () => "me/new.jpg" }));
vi.mock("@/components/Servers", () => ({ serverRpc: h.server }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { DailyDrop } from "@/components/DailyDrop";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ServerBattles, standing } from "@/components/ServerBattles";
import { Looks, YourLook } from "@/components/YourLook";
import { DROPS, dropFor } from "@/lib/daily-drop";
import { bubbleStyle, ownerOfPicture, PLAIN, setLooks } from "@/lib/looks";

const kiko = "11111111-1111-4111-8111-111111111111";
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
let mine: { app_color: string | null; chrome: boolean };
beforeEach(() => { mine = { app_color: null, chrome: false }; setLooks([]); h.rpc.mockReset().mockImplementation(async (fn: string) => ({ data: fn === "wc97_list" ? [] : fn === "wc97_mine" ? mine : null, error: null })); });
afterEach(cleanup);

it("finds whose picture it is from its address, and puts their frame on it", () => {
  expect(ownerOfPicture(`https://x.supabase.co/storage/v1/object/public/avatars/${kiko}/avatar-1.png`)).toBe(kiko);
  expect(ownerOfPicture("https://elsewhere.com/a.png")).toBeNull(); expect(ownerOfPicture(null)).toBeNull();
  setLooks([{ ...PLAIN, id: kiko, frame: "chrome" }]);
  const { container } = render(<ProfileAvatar src={`https://x/avatars/${kiko}/a.png`} name="kiko" />);
  expect(container.querySelector(".wc-frame-chrome")).not.toBeNull();
});

it("keeps words readable on any bubble color", () => {
  expect(bubbleStyle({ bubble: "box", color: "#ffd400" })).toMatchObject({ borderRadius: "4px", color: "#111111" });
  expect(bubbleStyle({ bubble: "plain", color: "#101010" })).toMatchObject({ color: "#ffffff" });
  expect(bubbleStyle(undefined)).toBeUndefined();
});

it("saves only what changed, keeps chrome locked until it's won, and puts on your app color", async () => {
  wrap(<YourLook userId="me" username="mar" avatar={null} />);
  fireEvent.click(await screen.findByText("Gothic"));
  expect(screen.getByText("Chrome").closest("button")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Move Eras up"));
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc97_set", { p: { name: "gothic", rows: ["pin", "eras", "highlights"] } }));
  cleanup();
  mine = { app_color: "#ff5fa2", chrome: true };
  const view = wrap(<Looks userId="me" />);
  await waitFor(() => expect(document.documentElement.style.getPropertyValue("--primary")).toBe("#ff5fa2"));
  view.unmount();
  expect(document.documentElement.style.getPropertyValue("--primary")).toBe("");
});

it("hides everybody's drop until yours is in", async () => {
  h.drop.mockResolvedValue({ day: "2026-12-24", mine: null, count: 3, drops: null });
  wrap(<DailyDrop userId="me" />);
  expect(await screen.findByText("3 photos hidden until yours is in")).toBeInTheDocument();
  expect(screen.getByText(dropFor("2026-12-24"))).toBeInTheDocument();
  h.post.mockResolvedValue({ ok: true });
  fireEvent.change(screen.getByLabelText("Drop a photo"), { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
  await waitFor(() => expect(h.post).toHaveBeenCalledWith({ data: { day: "2026-12-24", photo: "me/new.jpg" } }));
  expect(new Set(DROPS).size).toBe(DROPS.length);
});

it("shows this week's server battles, and nothing when there are none", async () => {
  const side = (name: string, points: number) => ({ id: name, slug: name, name, color: "#ffd400", points, joined: false });
  h.server.mockResolvedValue({ ends: "", battles: [{ a: side("Skate", 30), b: side("Archive", 10) }] });
  wrap(<ServerBattles userId="me" />);
  expect(await screen.findByText("Skate")).toBeInTheDocument();
  expect(standing(30, 10)).toBe(75); expect(standing(0, 0)).toBe(50);
  cleanup();
  h.server.mockResolvedValue({ ends: "", battles: [] });
  const { container } = wrap(<ServerBattles userId="me" />);
  await waitFor(() => expect(h.server).toHaveBeenCalledTimes(2));
  expect(container.textContent).toBe("");
});
