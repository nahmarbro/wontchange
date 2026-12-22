import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), moderate: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "11111111-1111-4111-8111-111111111111" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: h.rpc, storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn/${p}` } }) }) } },
}));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/posts.functions", () => ({ reportContent: vi.fn() }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ChangeMyMind, ThenNowCard } from "@/components/Minds";
import { MindsChangedBadge, WontChangePin } from "@/components/ProfileMinds";
import { SongPill } from "@/components/SongPill";
import { lasted } from "@/lib/minds";
import { argueTake, savePin } from "@/lib/minds.functions";

const me = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const takeId = "33333333-3333-4333-8333-333333333333";
const argId = "44444444-4444-4444-8444-444444444444";
const person = (id: string, username: string) => ({ id, username, display_name: "", avatar_url: null });
const take = (author: string, extra = {}) => ({
  id: takeId, body: "Crocs are fine", created_at: new Date().toISOString(), ended_at: null, winning_argument: null, changed: false, author: person(author, "poster"),
  arguments: [{ id: argId, body: "They have holes", created_at: new Date().toISOString(), author: person(author === me ? other : "55555555-5555-4555-8555-555555555555", "arguer") }], ...extra,
});
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
let answers: Record<string, unknown>;
beforeEach(() => {
  answers = {};
  h.moderate.mockReset().mockResolvedValue({ allowed: true, needsReview: false, categories: [], severity: "none", reason: "" });
  h.rpc.mockReset().mockImplementation((fn: string) => Promise.resolve({ data: answers[fn] ?? null, error: null }));
});

it("says how long something lasted", () => {
  const from = "2026-01-01T00:00:00Z";
  expect(lasted(from, "2026-01-01T00:00:20Z")).toBe("under a minute");
  expect(lasted(from, "2026-01-01T00:01:00Z")).toBe("1 minute");
  expect(lasted(from, "2026-01-02T00:00:00Z")).toBe("1 day");
  expect(lasted(from, "2026-06-01T00:00:00Z")).toBe("4 months");
  expect(lasted(from, "2029-01-02T00:00:00Z")).toBe("3 years");
});

it("never saves text the safety check blocks, wants reviewed, or can't check", async () => {
  h.moderate.mockResolvedValueOnce({ allowed: false, needsReview: false, categories: ["hate"], severity: "high", reason: "" });
  await expect(savePin({ data: { body: "bad" } })).rejects.toThrow();
  h.moderate.mockResolvedValueOnce({ allowed: true, needsReview: true, categories: [], severity: "none", reason: "" });
  await expect(argueTake({ data: { takeId, body: "hmm" } })).rejects.toThrow();
  h.moderate.mockRejectedValueOnce(new Error("down"));
  await expect(argueTake({ data: { takeId, body: "hmm" } })).rejects.toThrow();
  expect(h.rpc).not.toHaveBeenCalled();
});

it("passes on friendly database messages but hides technical ones", async () => {
  h.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "You get 2 tries per take" } });
  await expect(argueTake({ data: { takeId, body: "x" } })).rejects.toThrow("You get 2 tries per take");
  h.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "function wc67_argue not found" } });
  await expect(argueTake({ data: { takeId, body: "x" } })).rejects.toThrow("Couldn't post that. Try again.");
});

it("shows the pin, what didn't last and the badge, with no edit buttons for visitors", async () => {
  answers.wc67_profile = { pin: { id: "1", body: "Vans always", created_at: "2026-01-01T00:00:00Z" }, past: [{ id: "2", body: "Skinny jeans", created_at: "2026-01-01T00:00:00Z", ended_at: "2026-01-10T00:00:00Z" }], minds_changed: 3, then_now: [] };
  wrap(<><MindsChangedBadge userId={other} /><WontChangePin userId={other} own={false} /></>);
  expect(await screen.findByText("Vans always")).toBeInTheDocument();
  expect(screen.getByText("CHANGED 3 MINDS")).toBeInTheDocument();
  expect(screen.queryByText("I CHANGED MY MIND")).toBeNull();
  fireEvent.click(screen.getByText("WHAT CHANGED"));
  expect(screen.getByText("lasted 9 days")).toBeInTheDocument();
});

it("leaves the profile alone if pins can't load", async () => {
  h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } });
  const { container } = wrap(<WontChangePin userId={other} own />);
  await waitFor(() => expect(h.rpc).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(container).toBeEmptyDOMElement();
});

it("lets only the person who posted a take say who changed their mind", async () => {
  answers.wc67_list = [take(me)];
  const mine = wrap(<ChangeMyMind userId={me} />);
  fireEvent.click(await screen.findByText("YOU CHANGED MY MIND"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc67_settle", { p_user: me, p_take: takeId, p_argument: argId }));
  mine.unmount();
  answers.wc67_list = [take(other)];
  wrap(<ChangeMyMind userId={me} />);
  fireEvent.change(await screen.findByLabelText("Change their mind"), { target: { value: "Try them" } });
  expect(screen.queryByText("YOU CHANGED MY MIND")).toBeNull();
  fireEvent.click(screen.getByText("SEND"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc67_argue", { p_user: me, p_take: takeId, p_body: "Try them" }));
});

it("asks about an old post and saves both answers", async () => {
  answers.wc67_then_now_next = { post_id: takeId, caption: "old opinion", created_at: "2026-01-01T00:00:00Z" };
  wrap(<ThenNowCard userId={me} />);
  fireEvent.click(await screen.findByText("I CHANGED"));
  fireEvent.change(screen.getByLabelText("What do you think now?"), { target: { value: "new opinion" } });
  fireEvent.click(screen.getByText("SHOW BOTH"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc67_then_now_answer", { p_user: me, p_post: takeId, p_now: "new opinion" }));
  await waitFor(() => expect(screen.queryByText("old opinion")).toBeNull());
});

it("plays and pauses the song from the small pill, with controls tucked away", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { fireEvent.play(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  render(<SongPill url="https://x/song.mp3" title="Night Bus Home" art={null} />);
  expect(screen.queryByLabelText("Seek")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Play Night Bus Home" }));
  expect(await screen.findByRole("button", { name: "Pause Night Bus Home" })).toBeInTheDocument();
  expect(play).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Song controls" }));
  expect(screen.getByLabelText("Seek")).toBeInTheDocument();
});
