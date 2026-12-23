import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(), logo: vi.fn() }));
vi.mock("@/components/useLiveRoom", () => ({ liveRpc: h.rpc }));
vi.mock("@/lib/post-lookups", () => ({ badgeLogo: h.logo }));
import { BadgeChoice } from "@/components/BadgeChoice";
import { CustomVerificationBadge } from "@/components/wontchange-v63-badges";

const show = () => render(<QueryClientProvider client={new QueryClient()}><BadgeChoice userId="me" /><CustomVerificationBadge userId="me" fallback={<i>staff symbol</i>} /></QueryClientProvider>);

it("switches to the basic logo and back, right away", async () => {
  h.logo.mockResolvedValue("https://cdn/own.png");
  h.rpc.mockImplementation(async (fn: string, a?: { p_own: boolean }) => { if (fn === "wc77_my_badge") return "own"; h.logo.mockResolvedValue(a!.p_own ? "https://cdn/own.png" : "basic"); return null; });
  show();
  await waitFor(() => expect(screen.getByAltText("Verified")).toHaveAttribute("src", "https://cdn/own.png"));
  fireEvent.click(await screen.findByRole("button", { name: "Basic" }));
  await waitFor(() => expect(screen.getByLabelText("Verified").tagName.toLowerCase()).toBe("svg"));
  expect(screen.queryByText("staff symbol")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "My own" }));
  await waitFor(() => expect(screen.getByAltText("Verified")).toHaveAttribute("src", "https://cdn/own.png"));
});

it("offers nothing to someone without their own logo", async () => {
  h.logo.mockResolvedValue(undefined); h.rpc.mockReset().mockResolvedValue(null);
  show();
  await waitFor(() => expect(h.rpc).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "Basic" })).toBeNull();
  expect(screen.getByText("staff symbol")).toBeTruthy();
});
