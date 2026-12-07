import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { EventsPanel, NextEventBanner } from "@/components/ConversationTools";

const CHAT = "44444444-4444-4444-4444-444444444444";
const ME = "me";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  createEvent: vi.fn(),
  data: { events: [] as unknown[], rsvps: [] as unknown[], error: false },
}));
vi.mock("@/lib/group-events.functions", () => ({ createEvent: mocks.createEvent }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) => {
      const result = () =>
        mocks.data.error ? { data: null, error: { message: "nope" } } : { data: table === "wc65_events" ? mocks.data.events : mocks.data.rsvps, error: null };
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "order", "limit", "in", "gte"]) b[k] = () => b;
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
      return b;
    },
  },
}));

const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
const show = (node = <EventsPanel chatId={CHAT} userId={ME} pill="pill" />) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.createEvent.mockReset().mockResolvedValue({ id: "new" });
  mocks.data.error = false;
  mocks.data.events = [
    { id: "e1", creator_id: "other", title: "Park hang", place: "Central Park", starts_at: soon, cancelled_at: null },
    { id: "e2", creator_id: "other", title: "Old plan", place: null, starts_at: soon, cancelled_at: new Date().toISOString() },
  ];
  mocks.data.rsvps = [
    { event_id: "e1", user_id: "a", status: "going" },
    { event_id: "e1", user_id: ME, status: "maybe" },
    { event_id: "e1", user_id: "b", status: "no" },
  ];
});

it("lists upcoming events with answer counts, hides cancelled ones, and marks the viewer's answer", async () => {
  show();
  const card = await screen.findByLabelText("Event: Park hang");
  expect(card).toHaveTextContent("Central Park");
  expect(card).toHaveTextContent("1 going · 1 maybe · 1 can't");
  expect(screen.getByRole("button", { name: "Maybe" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Old plan")).toBeNull();
});

it("answers through the checked database function and clears an answer by tapping it again", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Going" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_rsvp", { p_event: "e1", p_status: "going" }));
  fireEvent.click(screen.getByRole("button", { name: "Maybe" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_rsvp", { p_event: "e1", p_status: null }));
});

it("creates an event through the safety-checked server function with an ISO time", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "New event" }));
  const post = screen.getByRole("button", { name: "Post event" });
  expect(post).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Movie night" } });
  fireEvent.change(screen.getByLabelText("Event place"), { target: { value: "Sam's" } });
  fireEvent.change(screen.getByLabelText("Event date and time"), { target: { value: "2030-05-01T19:30" } });
  fireEvent.click(post);
  await waitFor(() => expect(mocks.createEvent).toHaveBeenCalled());
  const arg = mocks.createEvent.mock.calls[0][0].data;
  expect(arg).toMatchObject({ chatId: CHAT, title: "Movie night", place: "Sam's" });
  expect(new Date(arg.startsAt).toISOString()).toBe(arg.startsAt);
});

it("shows the server's refusal when an event is blocked or over the limit", async () => {
  mocks.createEvent.mockRejectedValue(new Error("This chat already has 5 upcoming events. Cancel one first."));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "New event" }));
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Again" } });
  fireEvent.change(screen.getByLabelText("Event date and time"), { target: { value: "2030-05-01T19:30" } });
  fireEvent.click(screen.getByRole("button", { name: "Post event" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("5 upcoming events");
});

it("cancels an event through the checked function", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Cancel event" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_cancel_event", { p_event: "e1" }));
});

it("shows a friendly error when events cannot load", async () => {
  mocks.data.error = true;
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load events.");
});

it("shows the next event as a one-line banner, and nothing when there is none", async () => {
  const { unmount } = show(<NextEventBanner chatId={CHAT} />);
  const banner = await screen.findByLabelText("Next event");
  expect(banner).toHaveTextContent("Park hang");
  expect(banner).toHaveTextContent("1 going");
  unmount();
  mocks.data.events = [];
  show(<NextEventBanner chatId={CHAT} />);
  await waitFor(() => expect(screen.queryByLabelText("Next event")).toBeNull());
});
