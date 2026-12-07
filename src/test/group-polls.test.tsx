import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PollsPanel } from "@/components/ConversationTools";

const CHAT = "44444444-4444-4444-4444-444444444444";
const ME = "me";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  createPoll: vi.fn(),
  data: { polls: [] as unknown[], options: [] as unknown[], votes: [] as unknown[] },
}));
vi.mock("@/lib/group-polls.functions", () => ({ createPoll: mocks.createPoll }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) => {
      const result = () => ({
        data: table === "wc65_polls" ? mocks.data.polls : table === "wc65_poll_options" ? mocks.data.options : mocks.data.votes,
        error: null,
      });
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "order", "limit", "in"]) b[k] = () => b;
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
      return b;
    },
  },
}));

const pill = "pill";
const show = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PollsPanel chatId={CHAT} userId={ME} pill={pill} />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.createPoll.mockReset().mockResolvedValue({ id: "new" });
  mocks.data.polls = [{ id: "p1", creator_id: "other", question: "Pizza or tacos?", multi: false, closed_at: null }];
  mocks.data.options = [
    { id: "o1", poll_id: "p1", label: "Pizza", position: 1 },
    { id: "o2", poll_id: "p1", label: "Tacos", position: 2 },
  ];
  mocks.data.votes = [
    { option_id: "o1", user_id: "a" },
    { option_id: "o1", user_id: ME },
    { option_id: "o2", user_id: "b" },
  ];
});

it("shows each option with its count and share, and marks the viewer's own vote", async () => {
  show();
  const pizza = await screen.findByRole("button", { name: /Pizza/ });
  expect(pizza).toHaveAttribute("aria-pressed", "true");
  expect(pizza).toHaveTextContent("2 · 67%");
  expect(screen.getByRole("button", { name: /Tacos/ })).toHaveTextContent("1 · 33%");
  expect(screen.getByText("3 voters")).toBeInTheDocument();
});

it("votes and un-votes through the checked database function", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: /Tacos/ }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_vote", { p_option: "o2", p_on: true }));
  fireEvent.click(screen.getByRole("button", { name: /Pizza/ }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_vote", { p_option: "o1", p_on: false }));
});

it("shows the server's refusal instead of pretending a vote counted", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "This poll is closed" } });
  show();
  fireEvent.click(await screen.findByRole("button", { name: /Tacos/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This poll is closed");
});

it("disables voting on a closed poll and offers no close button", async () => {
  mocks.data.polls = [{ id: "p1", creator_id: "other", question: "Pizza or tacos?", multi: false, closed_at: "2026-12-07T10:00:00Z" }];
  show();
  const tacos = await screen.findByRole("button", { name: /Tacos/ });
  expect(tacos).toBeDisabled();
  expect(screen.getByText("(closed)")).toBeInTheDocument();
  expect(screen.queryByText("Close poll")).toBeNull();
});

it("closes a poll through the database function", async () => {
  show();
  fireEvent.click(await screen.findByText("Close poll"));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_close_poll", { p_poll: "p1" }));
});

it("creates a poll with only the filled-in options", async () => {
  mocks.data.polls = [];
  show();
  fireEvent.click(await screen.findByText("New poll"));
  const post = screen.getByRole("button", { name: "Post poll" });
  expect(post).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Poll question"), { target: { value: "Movie night?" } });
  fireEvent.change(screen.getByLabelText("Option 1"), { target: { value: "Fri" } });
  expect(post).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Option 2"), { target: { value: " Sat " } });
  fireEvent.click(screen.getByText("Add option"));
  fireEvent.click(post);
  await waitFor(() => expect(mocks.createPoll).toHaveBeenCalled());
  expect(mocks.createPoll.mock.calls[0][0]).toEqual({ data: { chatId: CHAT, question: "Movie night?", options: ["Fri", "Sat"], multi: false } });
});

it("keeps the form open and shows the reason when the poll is held back", async () => {
  mocks.data.polls = [];
  mocks.createPoll.mockRejectedValue(new Error("This was held for safety review."));
  show();
  fireEvent.click(await screen.findByText("New poll"));
  fireEvent.change(screen.getByLabelText("Poll question"), { target: { value: "q" } });
  fireEvent.change(screen.getByLabelText("Option 1"), { target: { value: "a" } });
  fireEvent.change(screen.getByLabelText("Option 2"), { target: { value: "b" } });
  fireEvent.click(screen.getByRole("button", { name: "Post poll" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("held for safety review");
  expect(screen.getByLabelText("Poll question")).toHaveValue("q");
});
