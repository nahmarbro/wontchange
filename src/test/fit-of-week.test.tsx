import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  ranking: [] as Record<string, unknown>[],
  rpcError: null as { message: string } | null,
  rpc: vi.fn(),
  posts: [] as Record<string, unknown>[],
  profile: { id: "w1", username: "winner", suspended: false } as Record<string, unknown> | null,
  winner: null as unknown,
  winnerError: false,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: (...args: unknown[]) => {
      state.rpc(...args);
      return Promise.resolve({ data: state.rpcError ? null : state.ranking, error: state.rpcError });
    },
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "in", "eq"]) b[k] = () => b;
      b.maybeSingle = async () => ({ data: state.profile, error: null });
      b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: table === "posts" ? state.posts : [], error: null }).then(res);
      return b;
    },
  },
}));
vi.mock("@/lib/posts.server", () => ({
  POST_SELECT: "x",
  toFeedPosts: async (rows: { id: string }[]) => rows.map((r) => ({ id: r.id, author: { id: "a", username: "u" } })),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (h: unknown) => h };
    return builder;
  },
}));
vi.mock("@/lib/fit.functions", async () => {
  const real = await vi.importActual<typeof import("@/lib/fit.functions")>("@/lib/fit.functions");
  return {
    ...real,
    getFitWinner: async () => {
      if (state.winnerError) throw new Error("down");
      return state.winner;
    },
  };
});

import { fitWindows } from "@/lib/fit";
import { FitCrown } from "@/components/FitCrown";

type Handler = () => Promise<unknown>;
// The crown test above replaces getFitWinner; the server tests need the real handlers.
const fit = (await vi.importActual("@/lib/fit.functions")) as typeof import("@/lib/fit.functions");
beforeEach(() => {
  state.ranking = [];
  state.rpcError = null;
  state.rpc.mockReset();
  state.posts = [];
  state.profile = { id: "w1", username: "winner", suspended: false };
  state.winner = null;
  state.winnerError = false;
});

it("measures the leaderboard over 7 days and the winner over the last full Monday-to-Sunday week", () => {
  // Wednesday 2026-12-09 15:00 UTC -> this Monday is 2026-12-07
  const w = fitWindows(new Date("2026-12-09T15:00:00Z"));
  expect(w.lastWeek.from.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  expect(w.lastWeek.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  expect(w.board.from.toISOString()).toBe("2026-12-02T15:00:00.000Z");
  // On a Monday the "last week" is the one that just ended; on a Sunday it is the week before this one.
  expect(fitWindows(new Date("2026-12-07T00:00:00Z")).lastWeek.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  expect(fitWindows(new Date("2026-12-13T23:59:00Z")).lastWeek.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
});

it("returns ranked fits in order, numbered from 1, skipping any that are no longer public", async () => {
  state.ranking = [
    { post_id: "p1", author_id: "a1", average: "9.50", total: "4" },
    { post_id: "gone", author_id: "a2", average: "9.00", total: "5" },
    { post_id: "p3", author_id: "a3", average: "8.00", total: "3" },
  ];
  state.posts = [{ id: "p3" }, { id: "p1" }];
  const board = (await (fit.getFitOfWeek as unknown as Handler)()) as { rank: number; average: number; total: number; post: { id: string } }[];
  expect(board.map((b) => [b.rank, b.post.id, b.average, b.total])).toEqual([[1, "p1", 9.5, 4], [2, "p3", 8, 3]]);
  expect(state.rpc).toHaveBeenCalledWith("wc65_fit_ranking", expect.objectContaining({ p_limit: 10 }));
});

it("returns an empty board when nothing has enough ratings", async () => {
  await expect((fit.getFitOfWeek as unknown as Handler)()).resolves.toEqual([]);
});

it("hides database details if the ranking fails", async () => {
  state.rpcError = { message: "relation secret does not exist" };
  await expect((fit.getFitOfWeek as unknown as Handler)()).rejects.toThrow("Couldn't load the Fit of the week.");
});

it("names last week's winner, but not a suspended member or an empty week", async () => {
  state.ranking = [{ post_id: "p1", author_id: "w1", average: "9.25", total: "6" }];
  await expect((fit.getFitWinner as unknown as Handler)()).resolves.toEqual({ userId: "w1", username: "winner", postId: "p1", average: 9.25 });
  state.profile = { id: "w1", username: "winner", suspended: true };
  await expect((fit.getFitWinner as unknown as Handler)()).resolves.toBeNull();
  state.ranking = [];
  await expect((fit.getFitWinner as unknown as Handler)()).resolves.toBeNull();
});

const crown = (userId: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><FitCrown userId={userId} /></QueryClientProvider>);
};

it("shows the crown only for the winner", async () => {
  state.winner = { userId: "w1", username: "winner", postId: "p1", average: 9 };
  crown("w1");
  expect(await screen.findByLabelText("Fit of the week winner")).toBeInTheDocument();
});

it("shows no crown for anyone else, or when the winner cannot be loaded", async () => {
  state.winner = { userId: "w1", username: "winner", postId: "p1", average: 9 };
  const a = crown("someone-else");
  await waitFor(() => expect(screen.queryByLabelText("Fit of the week winner")).toBeNull());
  a.unmount();
  state.winnerError = true;
  crown("w1");
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.queryByLabelText("Fit of the week winner")).toBeNull();
});
