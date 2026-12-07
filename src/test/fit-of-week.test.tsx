import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  ranking: [] as Row[],
  rankByWeek: {} as Record<string, Row[]>,
  rpcError: null as { message: string } | null,
  rpc: vi.fn(),
  posts: [] as Row[],
  wins: [] as Row[],
  people: [] as Row[],
  upserts: [] as { row: Row; options: unknown }[],
  winsReadError: false,
  clientWins: [] as unknown[],
  clientWinsError: false,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: (name: string, args: { p_from: string }) => {
      state.rpc(name, args);
      const rows = state.rankByWeek[args.p_from.slice(0, 10)] ?? state.ranking;
      return Promise.resolve({ data: state.rpcError ? null : rows, error: state.rpcError });
    },
    from: (table: string) => {
      let upsert: { row: Row; options: unknown } | null = null;
      const b: Record<string, unknown> = {};
      for (const k of ["select", "in", "eq", "order", "is", "gte", "limit"]) b[k] = () => b;
      b.upsert = (row: Row, options: unknown) => ((upsert = { row, options }), state.upserts.push(upsert), state.wins.push({ ...row }), b);
      b.then = (res: (v: unknown) => unknown) => {
        const data = table === "posts" ? state.posts : table === "wc65_fit_wins" ? [...state.wins].sort((x, y) => String(x.week_start).localeCompare(String(y.week_start))) : table === "profiles" ? state.people : [];
        const error = table === "wc65_fit_wins" && !upsert && state.winsReadError ? { message: "secret db detail" } : null;
        return Promise.resolve({ data: error ? null : data, error }).then(res);
      };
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
    getFitWins: async () => {
      if (state.clientWinsError) throw new Error("down");
      return state.clientWins;
    },
  };
});

import { CROWN_COLORS, crownColor, fitWindows, recentWeekStarts, weekLabel, weekWindow } from "@/lib/fit";
import { FitCrown, FitCrownRow } from "@/components/FitCrown";
const fit = (await vi.importActual("@/lib/fit.functions")) as typeof import("@/lib/fit.functions");

type Handler = () => Promise<unknown>;
const weeks = recentWeekStarts(new Date(), 8);

beforeEach(() => {
  fit.resetFitCaches();
  state.ranking = [];
  state.rankByWeek = {};
  state.rpcError = null;
  state.rpc.mockReset();
  state.posts = [];
  state.wins = [];
  state.people = [{ id: "w1", username: "winner", suspended: false }, { id: "w2", username: "other", suspended: false }];
  state.upserts = [];
  state.winsReadError = false;
  state.clientWins = [];
  state.clientWinsError = false;
});

it("measures the leaderboard over 7 days and the winner over the last full Monday-to-Sunday week", () => {
  const w = fitWindows(new Date("2026-12-09T15:00:00Z"));
  expect(w.lastWeek.from.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  expect(w.lastWeek.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  expect(w.board.from.toISOString()).toBe("2026-12-02T15:00:00.000Z");
  expect(fitWindows(new Date("2026-12-07T00:00:00Z")).lastWeek.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  expect(fitWindows(new Date("2026-12-13T23:59:00Z")).lastWeek.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
});

it("lists finished weeks newest first and labels them with their dates", () => {
  expect(recentWeekStarts(new Date("2026-12-09T15:00:00Z"), 3)).toEqual(["2026-11-30", "2026-11-23", "2026-11-16"]);
  expect(weekWindow("2026-11-30").to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  expect(weekLabel("2026-11-30")).toBe("Week of Nov 30, 2026");
});

it("gives each win its own crown colour, repeating only after the whole palette is used", () => {
  const first = Array.from({ length: CROWN_COLORS.length }, (_, i) => crownColor(i + 1));
  expect(new Set(first).size).toBe(CROWN_COLORS.length);
  expect(crownColor(CROWN_COLORS.length + 1)).toBe(crownColor(1));
});

it("returns ranked fits in order, numbered from 1, skipping any that are no longer public", async () => {
  state.ranking = [
    { post_id: "p1", author_id: "a1", average: "9.50", total: "4" },
    { post_id: "gone", author_id: "a2", average: "9.00", total: "5" },
    { post_id: "p3", author_id: "a3", average: "8.00", total: "3" },
  ];
  state.posts = [{ id: "p3" }, { id: "p1" }];
  const { board, recent } = (await (fit.getFitOfWeek as unknown as Handler)()) as { board: { rank: number; average: number; total: number; post: { id: string } }[]; recent: { id: string }[] };
  expect(board.map((b) => [b.rank, b.post.id, b.average, b.total])).toEqual([[1, "p1", 9.5, 4], [2, "p3", 8, 3]]);
  // Posts that are already on the board are not repeated in the "new this week" list.
  expect(recent).toEqual([]);
});

it("still lists this week's new posts when nothing has enough ratings yet, so no post is missing from the page", async () => {
  state.posts = [{ id: "n1" }, { id: "n2" }];
  const result = (await (fit.getFitOfWeek as unknown as Handler)()) as { board: unknown[]; recent: { id: string }[] };
  expect(result.board).toEqual([]);
  expect(result.recent.map((p) => p.id)).toEqual(["n1", "n2"]);
});

it("hides database details if loading the Fit of the week fails", async () => {
  state.rpcError = { message: "relation secret does not exist" };
  await expect((fit.getFitOfWeek as unknown as Handler)()).rejects.toThrow("Couldn't load the Fit of the week.");
});

it("records a finished week's winner once, with the week's date", async () => {
  state.rankByWeek[weeks[0]] = [{ post_id: "p1", author_id: "w1", average: "9.25", total: "6" }];
  const wins = (await (fit.getFitWins as unknown as Handler)()) as { weekStart: string; username: string; number: number; average: number }[];
  expect(state.upserts).toHaveLength(1);
  expect(state.upserts[0].row).toEqual({ week_start: weeks[0], user_id: "w1", post_id: "p1", average: 9.25, total: 6 });
  expect(state.upserts[0].options).toEqual({ onConflict: "week_start", ignoreDuplicates: true });
  expect(wins).toEqual([expect.objectContaining({ weekStart: weeks[0], username: "winner", number: 1, average: 9.25 })]);
});

it("never re-decides a week that already has a recorded winner", async () => {
  state.wins = [{ week_start: weeks[1], user_id: "w2", post_id: null, average: 9, total: 3 }];
  state.rankByWeek[weeks[1]] = [{ post_id: "p9", author_id: "w1", average: "10", total: "9" }];
  const wins = (await (fit.getFitWins as unknown as Handler)()) as { username: string }[];
  expect(state.upserts.some((u) => u.row.week_start === weeks[1])).toBe(false);
  expect(wins.map((w) => w.username)).toEqual(["other"]);
});

it("counts each member's wins from their first, lists newest week first, and hides suspended members", async () => {
  state.wins = [
    { week_start: weeks[3], user_id: "w1", post_id: null, average: 9, total: 4 },
    { week_start: weeks[2], user_id: "w2", post_id: null, average: 8, total: 3 },
    { week_start: weeks[1], user_id: "w1", post_id: null, average: 9.5, total: 5 },
    { week_start: weeks[0], user_id: "w3", post_id: null, average: 7, total: 3 },
  ];
  state.people = [{ id: "w1", username: "winner", suspended: false }, { id: "w2", username: "other", suspended: false }, { id: "w3", username: "paused", suspended: true }];
  const wins = (await (fit.getFitWins as unknown as Handler)()) as { weekStart: string; username: string; number: number }[];
  expect(wins.map((w) => [w.weekStart, w.username, w.number])).toEqual([[weeks[1], "winner", 2], [weeks[2], "other", 1], [weeks[3], "winner", 1]]);
});

it("still returns saved wins when checking a week fails, and hides database details if reading fails", async () => {
  state.rpcError = { message: "boom" };
  state.wins = [{ week_start: weeks[5], user_id: "w1", post_id: null, average: 9, total: 4 }];
  await expect((fit.getFitWins as unknown as Handler)()).resolves.toHaveLength(1);
  state.winsReadError = true;
  fit.resetFitCaches();
  await expect((fit.getFitWins as unknown as Handler)()).rejects.toThrow("Couldn't load the Fit of the week wins.");
});

const win = (weekStart: string, userId: string, username: string, number: number) => ({ weekStart, userId, username, postId: null, average: 9, total: 4, number });
const renderWith = (node: React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};

it("shows a small crown with the win count and latest week beside a winner's name", async () => {
  state.clientWins = [win("2026-12-07", "w1", "winner", 2), win("2026-11-30", "w1", "winner", 1)];
  renderWith(<FitCrown userId="w1" />);
  const crown = await screen.findByRole("img", { name: /Fit of the week winner · 2 wins · latest: Week of Dec 7, 2026/ });
  expect(crown).toHaveTextContent("×2");
});

it("shows every crown on a profile, each in its own colour and labelled with its week", async () => {
  state.clientWins = [win("2026-12-07", "w1", "winner", 2), win("2026-11-30", "w1", "winner", 1), win("2026-11-30", "w2", "other", 1)];
  renderWith(<FitCrownRow userId="w1" />);
  const row = await screen.findByLabelText("Fit of the week wins");
  expect(row).toHaveTextContent("2 WINS");
  const crowns = within(row).getAllByRole("img");
  expect(crowns.map((c) => c.getAttribute("aria-label"))).toEqual([
    "Fit of the week winner, Week of Nov 30, 2026",
    "Fit of the week winner, Week of Dec 7, 2026",
  ]);
  const fills = crowns.map((c) => c.querySelector("path")!.getAttribute("fill"));
  expect(fills).toEqual([crownColor(1), crownColor(2)]);
  expect(fills[0]).not.toBe(fills[1]);
});

it("shows nothing for members who never won, or when wins cannot be loaded", async () => {
  state.clientWins = [win("2026-12-07", "w1", "winner", 1)];
  const a = renderWith(<><FitCrown userId="nobody" /><FitCrownRow userId="nobody" /></>);
  await waitFor(() => expect(a.container.querySelector("svg")).toBeNull());
  a.unmount();
  state.clientWinsError = true;
  const b = renderWith(<><FitCrown userId="w1" /><FitCrownRow userId="w1" /></>);
  await new Promise((r) => setTimeout(r, 30));
  expect(b.container.querySelector("svg")).toBeNull();
});

it("shares one lookup between simultaneous visitors and remembers nothing when it fails", async () => {
  const load = vi.fn(async () => "answer");
  const once = fit.memoFor(60_000, load);
  await Promise.all(Array.from({ length: 50 }, () => once()));
  expect(load).toHaveBeenCalledTimes(1);
  const flaky = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue("ok");
  const retry = fit.memoFor(60_000, flaky);
  await expect(retry()).rejects.toThrow("down");
  await expect(retry()).resolves.toBe("ok");
  expect(flaky).toHaveBeenCalledTimes(2);
});

it("serves the board and wins from the shared answer instead of asking the database again", async () => {
  state.ranking = [{ post_id: "p1", author_id: "a1", average: "9", total: "3" }];
  state.posts = [{ id: "p1" }];
  await (fit.getFitOfWeek as unknown as Handler)();
  const calls = state.rpc.mock.calls.length;
  await (fit.getFitOfWeek as unknown as Handler)();
  expect(state.rpc.mock.calls.length).toBe(calls);
});
