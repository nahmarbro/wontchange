import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  verdict: { allowed: true, needsReview: false } as Record<string, unknown>,
  moderateThrows: false,
  rpc: vi.fn(),
  moderated: [] as string[],
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/moderation.server", () => ({
  moderate: async (text: string) => {
    state.moderated.push(text);
    if (state.moderateThrows) throw new Error("reviewer down");
    return state.verdict;
  },
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (h: unknown) => h };
    return builder;
  },
}));
import { createPoll } from "@/lib/group-polls.functions";

type Handler = (a: { data: unknown; context: unknown }) => Promise<unknown>;
const run = () =>
  (createPoll as unknown as Handler)({
    data: { chatId: "44444444-4444-4444-4444-444444444444", question: "Pizza?", options: ["Yes", "No"], multi: false },
    context: { supabase: { rpc: state.rpc } },
  });

beforeEach(() => {
  state.verdict = { allowed: true, needsReview: false };
  state.moderateThrows = false;
  state.moderated = [];
  state.rpc.mockReset().mockResolvedValue({ data: "poll-id", error: null });
});

it("checks the question and every option, then creates the poll as the signed-in user", async () => {
  await expect(run()).resolves.toEqual({ id: "poll-id" });
  expect(state.moderated[0]).toBe("Pizza?\nYes\nNo");
  expect(state.rpc).toHaveBeenCalledWith("wc65_create_poll", {
    p_chat: "44444444-4444-4444-4444-444444444444",
    p_question: "Pizza?",
    p_options: ["Yes", "No"],
    p_multi: false,
  });
});

it("never creates a poll the safety check blocks or wants reviewed", async () => {
  state.verdict = { allowed: false, needsReview: false, severity: "high", categories: ["hate"], reason: "x" };
  await expect(run()).rejects.toThrow();
  state.verdict = { allowed: true, needsReview: true };
  await expect(run()).rejects.toThrow();
  expect(state.rpc).not.toHaveBeenCalled();
});

it("fails closed when the safety check cannot run", async () => {
  state.moderateThrows = true;
  await expect(run()).rejects.toThrow();
  expect(state.rpc).not.toHaveBeenCalled();
});

it("passes the database's refusal back (not a member, not a group, too many polls)", async () => {
  state.rpc.mockResolvedValue({ data: null, error: { message: "Polls are for group chats" } });
  await expect(run()).rejects.toThrow("Polls are for group chats");
});
