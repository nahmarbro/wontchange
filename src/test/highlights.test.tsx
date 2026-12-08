import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  add: vi.fn(), remove: vi.fn(), del: vi.fn(), get: vi.fn(),
  tables: {} as Record<string, { data: unknown; error?: unknown }>,
  filters: [] as [string, unknown][],
  moderate: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const b: Record<string, unknown> = {}; b.middleware = () => b; b.inputValidator = () => b; b.handler = (fn: unknown) => fn; return b; },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "order", "limit", "in", "maybeSingle"]) b[k] = () => b;
      b.eq = (c: string, v: unknown) => { h.filters.push([c, v]); return b; };
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(h.tables[table] ?? { data: [] }).then(res);
      b.maybeSingle = () => Promise.resolve(h.tables[table] ?? { data: null });
      return b;
    },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "pub" } }), createSignedUrls: async () => ({ data: [], error: null }) }) },
  },
}));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/posts.server", () => ({
  POST_SELECT: "x",
  toFeedPosts: async (rows: { id: string }[]) => rows.map((r) => ({ ...r, author: { id: "o", username: "ann", display_name: "", avatar_url: null }, caption: "", media_url: `m-${r.id}`, media_type: "image", status: "published" })),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/PostCard", () => ({ Caption: () => null, MusicBar: () => null, PostMedia: ({ post }: { post: { id: string } }) => <div>media {post.id}</div> }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: ({ name }: { name: string }) => <span>{name}</span> }));
vi.mock("@/components/MusicLinkPicker", () => ({ MusicLinkChip: () => null }));

import { addToHighlight, getHighlights } from "@/lib/highlights.functions";
import { AddToHighlight, HighlightsRow } from "@/components/Highlights";
import * as fns from "@/lib/highlights.functions";

const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
type Call<T> = (o: { data?: unknown; context?: unknown }) => Promise<T>;

beforeEach(() => {
  h.tables = {}; h.filters = []; h.moderate.mockReset().mockResolvedValue({ allowed: true, needsReview: false }); h.rpc.mockReset().mockResolvedValue({ error: null });
});

it("lists only public, live, published stories in each highlight, skipping empty highlights", async () => {
  h.tables = {
    profiles: { data: { id: "o" } },
    wc66_highlights: { data: [{ id: "h1", title: "Summer" }, { id: "h2", title: "Gone" }] },
    wc66_highlight_items: { data: [{ highlight_id: "h1", post_id: "p1" }, { highlight_id: "h1", post_id: "p2" }, { highlight_id: "h2", post_id: "p9" }] },
    posts: { data: [{ id: "p1" }, { id: "p2" }] },
  };
  const out = await (getHighlights as unknown as Call<{ id: string; title: string; stories: { id: string }[] }[]>)({ data: { username: "Ann" } });
  expect(out).toEqual([{ id: "h1", title: "Summer", stories: [expect.objectContaining({ id: "p1" }), expect.objectContaining({ id: "p2" })] }]);
  expect(h.filters).toEqual(expect.arrayContaining([["status", "published"], ["kind", "story"], ["audience", "public"], ["username", "ann"]]));
  h.tables.profiles = { data: null };
  expect(await (getHighlights as unknown as Call<unknown[]>)({ data: { username: "nobody" } })).toEqual([]);
});

it("safety-checks a new highlight name and refuses it when blocked, without calling the database", async () => {
  h.moderate.mockResolvedValue({ allowed: false, needsReview: false, reason: "no", severity: "high", categories: ["x"] });
  const ctx = { supabase: { rpc: h.rpc } };
  await expect((addToHighlight as unknown as Call<unknown>)({ data: { postId: "p1", title: "bad" }, context: ctx })).rejects.toThrow();
  h.moderate.mockResolvedValue({ allowed: true, needsReview: true });
  await expect((addToHighlight as unknown as Call<unknown>)({ data: { postId: "p1", title: "unsure" }, context: ctx })).rejects.toThrow();
  expect(h.rpc).not.toHaveBeenCalled();
  h.moderate.mockResolvedValue({ allowed: true, needsReview: false });
  await (addToHighlight as unknown as Call<unknown>)({ data: { postId: "p1", title: "Summer" }, context: ctx });
  expect(h.rpc).toHaveBeenCalledWith("wc66_highlight_add", { p_post: "p1", p_highlight: null, p_title: "Summer" });
  await (addToHighlight as unknown as Call<unknown>)({ data: { postId: "p1", highlightId: "h1" }, context: ctx });
  expect(h.rpc).toHaveBeenLastCalledWith("wc66_highlight_add", { p_post: "p1", p_highlight: "h1", p_title: null });
  await expect((addToHighlight as unknown as Call<unknown>)({ data: { postId: "p1" }, context: ctx })).rejects.toThrow(/name/);
});

it("shows highlight circles on a profile, opens one, and lets only the owner remove stories", async () => {
  h.tables = {
    profiles: { data: { id: "o" } },
    wc66_highlights: { data: [{ id: "h1", title: "Summer" }] },
    wc66_highlight_items: { data: [{ highlight_id: "h1", post_id: "p1" }] },
    posts: { data: [{ id: "p1" }] },
  };
  const view = wrap(<HighlightsRow username="ann" ownerId="o" currentUserId="visitor" />);
  fireEvent.click(await screen.findByRole("button", { name: /Summer/ }));
  expect(await screen.findByText("media p1")).toBeTruthy();
  expect(screen.queryByText("Remove this story")).toBeNull();
  view.unmount();
  wrap(<HighlightsRow username="ann" ownerId="o" currentUserId="o" />);
  fireEvent.click(await screen.findByRole("button", { name: /Summer/ }));
  expect(await screen.findByText("Remove this story")).toBeTruthy();
  expect(screen.getByText("Delete highlight")).toBeTruthy();
});

it("lets you add your story to a new highlight", async () => {
  const spy = vi.spyOn(fns, "addToHighlight").mockResolvedValue({ ok: true } as never);
  h.tables = { profiles: { data: { id: "o" } }, wc66_highlights: { data: [] } };
  wrap(<AddToHighlight storyId="p1" username="ann" />);
  fireEvent.click(screen.getByRole("button", { name: "ADD TO HIGHLIGHT" }));
  fireEvent.change(screen.getByLabelText("New highlight name"), { target: { value: "Trip" } });
  fireEvent.click(screen.getByRole("button", { name: "CREATE" }));
  await waitFor(() => expect(spy).toHaveBeenCalledWith({ data: { postId: "p1", title: "Trip" } }));
});
