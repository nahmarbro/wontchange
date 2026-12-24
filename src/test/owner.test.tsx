import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(), look: {} as Record<string, unknown>, co: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/Live", () => ({ LiveStaff: () => <p>switches</p> }));
vi.mock("@/components/AnnouncementForm", () => ({ AnnouncementForm: () => <p>announce</p> }));
import { OwnerName } from "@/components/OwnerName";
import { OwnerSettings } from "@/components/OwnerSettings";
import { PinToFeed } from "@/components/PinToFeed";

beforeEach(() => {
  h.co = { id: "change", username: "change", top: false, called: "jaedn", auto_pin: true, entrance: true, glow: true, name: true, tag: "CO-OWNER", profile: true, colors: ["#444444", "#555555", "#666666"], dots: [], post: null };
  h.look = { id: "mar", username: "mar", top: true, called: null, auto_pin: true, entrance: true, glow: true, name: true, tag: "OWNER", profile: true, colors: ["#111111", "#222222", "#333333"], dots: ["#ffc2d9", "#c9f2c7"], post: null };
  h.rpc.mockReset().mockImplementation(async (fn: string, a?: { p: object }) => {
    if (fn === "wc81_set") h.look = { ...h.look, ...a!.p };
    return { data: fn === "wc82_looks" ? [h.look, h.co] : fn === "wc81_stats" ? { members: 78, joined_today: 2, joined_week: 9, posts: 100, posts_today: 4, stories_today: 1, comments_today: 3, lives_now: 1, lives_today: 5, in_lives: 6 } : null, error: null };
  });
});
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

it("gives only the owner the special name and tag", async () => {
  show(<><OwnerName userId="mar">@mar</OwnerName><OwnerName userId="kuta">@kuta</OwnerName></>);
  expect(await screen.findByText("OWNER")).toBeInTheDocument();
  expect(screen.getByText("@mar")).toHaveClass("wc-owner-name");
  expect(screen.getByText("@kuta")).not.toHaveClass("wc-owner-name");
});
it("shows the owner's settings to the owner and nothing to anybody else", async () => {
  const other = show(<OwnerSettings userId="kuta" />);
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc82_looks", {}));
  expect(other.container).toBeEmptyDOMElement();
  other.unmount();
  show(<OwnerSettings userId="mar" />);
  expect(await screen.findByText("78")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Pin my lives by itself" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc81_set", { p: { auto_pin: false } }));
  await waitFor(() => expect(screen.getByRole("switch", { name: "Pin my lives by itself" })).toHaveAttribute("aria-checked", "false"));
});
it("lets the owner pin their own post and take it down again", async () => {
  show(<PinToFeed postId="p1" userId="mar" />);
  fireEvent.click(await screen.findByText("Pin to top of feed"));
  fireEvent.click(await screen.findByText("Unpin from the feed"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc81_set", { p: { post: null } }));
});
it("gives a co-owner the same settings with their own look and entrance name", async () => {
  show(<><OwnerName userId="change">@change</OwnerName><OwnerSettings userId="change" /></>);
  expect(await screen.findByText("CO-OWNER")).toBeInTheDocument();
  expect(screen.getByText('People see "jaedn is here"')).toBeInTheDocument();
  expect(screen.getByText("announce")).toBeInTheDocument();
  expect(screen.getByText("switches")).toBeInTheDocument();
  expect(screen.getByText(/mix in with @mar's/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try your entrance" }));
  expect(screen.getByRole("status")).toHaveTextContent("jaednis here");
});
