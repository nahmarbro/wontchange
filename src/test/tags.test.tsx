import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(), words: vi.fn(async () => ({ ok: true })), tags: [] as Record<string, unknown>[], people: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/lib/tags.functions", () => ({ saveMyTagWords: h.words }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { OwnerName } from "@/components/OwnerName";
import { PinToFeed } from "@/components/PinToFeed";
import { MyTag, TagsPage } from "@/components/Tags";
import { soundsLikeStaff } from "@/lib/tags";

const tag = { id: "bo", username: "bo", tag: "DAY ONE", colors: ["#111111", "#222222", "#333333"], name: true, profile: false, entrance: false, glow: false, own_colors: false, own_words: false };
beforeEach(() => {
  h.tags = [tag];
  h.people = [{ id: "amy", username: "amy", display_name: "Amy", avatar_url: null }, { id: "bo", username: "bo", display_name: "Bo", avatar_url: null }];
  h.rpc.mockImplementation(async (fn: string) => ({ data: fn === "wc93_list" ? h.tags : fn === "wc93_people" ? h.people : fn === "wc82_looks" ? [] : null, error: null }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

it("shows a member's tag by their name in letters you can read, without giving them the owner's tools", async () => {
  show(<><OwnerName userId="bo">@bo</OwnerName><OwnerName userId="amy">@amy</OwnerName><PinToFeed postId="p" userId="bo" /></>);
  expect(await screen.findByText("DAY ONE")).toHaveStyle({ color: "#ffffff" });
  expect(screen.getByText("@bo")).toHaveClass("wc-owner-name");
  expect(screen.getByText("@amy")).not.toHaveClass("wc-owner-name");
  expect(screen.queryByText("Pin to top of feed")).toBeNull();
});
it("lets the owner give somebody a tag with its own color and rules", async () => {
  show(<TagsPage />);
  fireEvent.click(await screen.findByRole("button", { name: /@amy/ }));
  expect(screen.getByRole("button", { name: "Give tag" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("What it says"), { target: { value: " ARTIST " } });
  fireEvent.change(screen.getByLabelText("Tag color"), { target: { value: "#00ff00" } });
  fireEvent.click(screen.getByRole("switch", { name: "Pick their own colors" }));
  fireEvent.click(screen.getByRole("button", { name: "Give tag" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc93_give", { p_user: "amy", p: { tag: "ARTIST", colors: ["#ff5fa2", "#00ff00", "#3dc9ff"], name: true, profile: false, entrance: false, glow: false, own_colors: true, own_words: false } }));
});
it("takes a tag away in two taps", async () => {
  show(<TagsPage />);
  fireEvent.click(await screen.findByRole("button", { name: /@bo/ }));
  fireEvent.click(screen.getByText("Take tag away"));
  expect(h.rpc).not.toHaveBeenCalledWith("wc93_take", expect.anything());
  fireEvent.click(screen.getByText("Yes, take it away"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc93_take", { p_user: "bo" }));
});
it("is closed to everybody but the owner", async () => {
  h.people = null;
  show(<TagsPage />);
  expect(await screen.findByText("Only the owner can open this.")).toBeInTheDocument();
});
it("shows a member only what the owner lets them change", async () => {
  show(<><MyTag userId="bo" /><OwnerName userId="bo">@bo</OwnerName></>);
  await screen.findByText("DAY ONE");
  expect(screen.queryByText("Your tag")).toBeNull();
  cleanup();
  h.tags = [{ ...tag, own_words: true }];
  show(<MyTag userId="bo" />);
  fireEvent.change(await screen.findByLabelText("What your tag says"), { target: { value: "dj bo" } });
  expect(screen.queryByLabelText("Tag color")).toBeNull();
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(h.words).toHaveBeenCalledWith({ data: { tag: "dj bo" } }));
});
it("keeps members from picking words that pass as staff", () => {
  for (const word of ["OWNER", "0wner", "co-owner", "A D M I N", "mod", "The Mod", "staff"]) expect(soundsLikeStaff(word), word).toBe(true);
  for (const word of ["modern", "DJ", "day one", "model"]) expect(soundsLikeStaff(word), word).toBe(false);
});
