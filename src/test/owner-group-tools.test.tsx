import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OwnerGroupTools } from "@/components/ConversationTools";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
afterEach(() => { cleanup(); rpc.mockReset(); });
const show = () => render(<QueryClientProvider client={new QueryClient()}><OwnerGroupTools chatId="g" pill="" /></QueryClientProvider>);

it("shows nothing to anybody but the owner", async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  show();
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("wc88_group_people", { p_chat: "g" }));
  expect(screen.queryByText("Owner controls")).toBeNull();
});

it("lets the owner ban the group's creator, with a second tap", async () => {
  rpc.mockImplementation(async (name: string) => ({ data: name === "wc88_group_people" ? { people: [{ id: "c", username: "cy", creator: true }], banned: [{ id: "b", username: "bo" }] } : null, error: null }));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Kick or ban @cy" }));
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/You'll run this group instead of them/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ban" }));
  expect(await screen.findByText("@cy was banned.")).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith("wc88_group_remove", { p_chat: "g", p_user: "c", p_ban: true });
  fireEvent.click(screen.getByRole("button", { name: "Unban @bo" }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("wc88_group_unban", { p_chat: "g", p_user: "b" }));
});
