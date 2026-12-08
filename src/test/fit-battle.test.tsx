import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error?: unknown }>,
  upserts: [] as unknown[],
  battleReads: 0,
  vote: vi.fn(),
  getBattle: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const b: Record<string, unknown> = {}; b.middleware = () => b; b.inputValidator = () => b; b.handler = (fn: unknown) => fn; return b; },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "gte", "is", "order", "limit", "in"]) b[k] = () => b;
      b.upsert = (row: unknown) => { h.upserts.push(row); return Promise.resolve({ error: null }); };
      b.maybeSingle = () => { if (table === "wc66_fit_battles") h.battleReads++; return Promise.resolve(h.tables[table + (table === "wc66_fit_battles" ? `#${h.battleReads}` : "")] ?? h.tables[table] ?? { data: null }); };
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(h.tables[table] ?? { data: [] }).then(res);
      return b;
    },
  },
}));
vi.mock("@/lib/posts.server", () => ({
  POST_SELECT: "x",
  toFeedPosts: async (rows: { id: string; author: string }[]) => rows.map((r) => ({ id: r.id, caption: "", author: { id: r.author, username: `u-${r.author}`, display_name: "", avatar_url: null } })),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/PostCard", () => ({ PostCard: ({ post }: { post: { id: string } }) => <article>post {post.id}</article> }));
vi.mock("@/lib/fit-battle.functions", async (orig) => {
  const real = await orig<typeof import("@/lib/fit-battle.functions")>();
  return { ...real, getFitBattle: h.getBattle, voteFitBattle: h.vote };
});

import { pickPair, utcDay, yesterdayOf } from "@/lib/fit-battle";
import { FitBattle } from "@/components/FitBattle";
const actual = await vi.importActual<typeof import("@/lib/fit-battle.functions")>("@/lib/fit-battle.functions");

const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => {
  h.tables = {}; h.upserts = []; h.battleReads = 0;
  h.vote.mockReset().mockResolvedValue({ ok: true });
  h.getBattle.mockReset();
});

it("pairs two fits by different people and needs at least two authors", () => {
  const posts = [{ id: "1", user_id: "a" }, { id: "2", user_id: "a" }, { id: "3", user_id: "b" }];
  for (let i = 0; i < 40; i++) {
    const pair = pickPair(posts)!;
    expect(new Set(pair.map((p) => p.user_id)).size).toBe(2);
    expect(pair[0].id).not.toBe(pair[1].id);
  }
  expect(pickPair([{ id: "1", user_id: "a" }, { id: "2", user_id: "a" }])).toBeNull();
  expect(pickPair([])).toBeNull();
  expect(yesterdayOf("2026-03-01")).toBe("2026-02-28");
  expect(utcDay(new Date("2026-12-07T23:59:59Z"))).toBe("2026-12-07");
});

it("hides the vote counts until you have voted", async () => {
  const get = actual.getFitBattle as unknown as (o: { context: { userId: string } }) => Promise<{ today: { counts: unknown; myVote: unknown; isParticipant: boolean } | null }>;
  const battle = { data: { day: utcDay(), post_a: "p1", post_b: "p2" } };
  h.tables = {
    wc66_fit_battles: battle,
    posts: { data: [{ id: "p1", author: "x" }, { id: "p2", author: "y" }] },
    wc66_fit_battle_votes: { data: [{ choice: "a" }, { choice: "b" }, { choice: "a" }] },
  };
  // a viewer who hasn't voted: the vote lookup (maybeSingle) finds nothing, so no counts
  const before = await get({ context: { userId: "viewer" } });
  expect(before.today).toMatchObject({ myVote: null, isParticipant: false, counts: null });
  // the owner of one of the fits can see counts but is marked as a participant
  const own = await get({ context: { userId: "x" } });
  expect(own.today).toMatchObject({ isParticipant: true, counts: { a: 2, b: 1 } });
});

it("lets you vote once, then shows the result and your pick", async () => {
  const post = (id: string, author: string) => ({ id, caption: "", author: { id: author, username: `u-${author}` } });
  const day = utcDay();
  h.getBattle.mockResolvedValueOnce({ today: { day, a: post("p1", "x"), b: post("p2", "y"), myVote: null, isParticipant: false, counts: null }, yesterday: null });
  h.getBattle.mockResolvedValue({ today: { day, a: post("p1", "x"), b: post("p2", "y"), myVote: "b", isParticipant: false, counts: { a: 1, b: 3 } }, yesterday: { day: "d", a: post("p3", "z"), b: post("p4", "w"), counts: { a: 5, b: 2 } } });
  wrap(<FitBattle userId="me" />);
  fireEvent.click(await screen.findByRole("button", { name: "VOTE FOR RIGHT" }));
  await waitFor(() => expect(h.vote).toHaveBeenCalledWith({ data: { day, choice: "b" } }));
  expect(await screen.findByText("YOUR VOTE")).toBeTruthy();
  expect(screen.getByText(/3 votes · 75%/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /VOTE FOR/ })).toBeNull();
  expect(screen.getByText(/@u-z won/)).toBeTruthy();
});

it("says so when there is no battle yet", async () => {
  h.getBattle.mockResolvedValue({ today: null, yesterday: null });
  wrap(<FitBattle userId="me" />);
  expect(await screen.findByText(/No battle yet/)).toBeTruthy();
});
