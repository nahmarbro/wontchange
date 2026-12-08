import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  setCloseFriend: vi.fn(),
  getCloseFriends: vi.fn(),
  createPost: vi.fn(),
  rls: { data: [] as { id: string }[], error: null as unknown },
  admin: { data: [] as unknown[], error: null as unknown },
  adminIds: [] as unknown[],
  statusFilters: [] as unknown[],
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = (fn: unknown) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/close-friends.functions", async (orig) => {
  const real = await orig<typeof import("@/lib/close-friends.functions")>();
  return { ...real, setCloseFriend: h.setCloseFriend, getCloseFriends: h.getCloseFriends };
});
vi.mock("@/lib/posts.functions", () => ({ createPost: h.createPost, CAROUSEL_PHOTO_LIMIT: 8 * 1024 * 1024 }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({ upload: vi.fn().mockResolvedValue({ error: null }) }) }, from: () => ({}) } }));
vi.mock("@/lib/profiles", () => ({
  explorePeopleQuery: (name: string) => ({ queryKey: ["people", name], enabled: name.length > 0, queryFn: async () => [{ id: "f1", username: "sam", display_name: "Sam", avatar_url: null }, { id: "me", username: "me", display_name: "Me", avatar_url: null }] }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "order"]) b[k] = (...a: unknown[]) => { if (k === "eq" && a[0] === "status") h.statusFilters.push(a[1]); return b; };
      b.in = (_c: string, ids: unknown) => { h.adminIds.push(ids); return b; };
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(h.admin).then(res);
      return b;
    },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "x" } }), createSignedUrls: async () => ({ data: [], error: null }) }) },
  },
}));

import { getFriendStories } from "@/lib/close-friends.functions";
import { CloseFriendsManager } from "@/components/CloseFriendsManager";
import { Composer } from "@/components/Composer";

const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => {
  h.setCloseFriend.mockReset().mockResolvedValue({ ok: true });
  h.getCloseFriends.mockReset().mockResolvedValue([{ id: "f2", username: "kim", display_name: "Kim" }]);
  h.createPost.mockReset().mockResolvedValue({ ok: true, message: "ok" });
  h.adminIds.length = 0; h.statusFilters.length = 0;
  globalThis.URL.createObjectURL = vi.fn(() => "blob:x");
  globalThis.URL.revokeObjectURL = vi.fn();
});

function fakeContext(rows: { id: string }[], error: unknown = null) {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "gt", "order", "limit"]) chain[k] = () => chain;
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: rows, error }).then(res);
  return { supabase: { from: () => chain } };
}

it("loads only the stories the database lets you read, never anything else", async () => {
  const run = getFriendStories as unknown as (o: { context: unknown }) => Promise<unknown[]>;
  h.admin = { data: [], error: null };
  await expect(run({ context: fakeContext([]) })).resolves.toEqual([]);
  expect(h.adminIds).toHaveLength(0);
  await run({ context: fakeContext([{ id: "s1" }, { id: "s2" }]) });
  expect(h.adminIds).toEqual([["s1", "s2"]]);
  expect(h.statusFilters).toContain("friends");
  await expect(run({ context: fakeContext([], { message: "x" }) })).rejects.toThrow(/close friends stories/);
});

it("adds and removes close friends from the Settings list", async () => {
  wrap(<CloseFriendsManager userId="me" />);
  expect(await screen.findByText("@kim")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(h.setCloseFriend).toHaveBeenCalledWith({ data: { friendId: "f2", on: false } }));
  fireEvent.change(screen.getByLabelText("Find people to add"), { target: { value: "sam" } });
  expect(await screen.findByText("@sam")).toBeTruthy();
  expect(screen.queryByText("@me")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "ADD" }));
  await waitFor(() => expect(h.setCloseFriend).toHaveBeenCalledWith({ data: { friendId: "f1", on: true } }));
});

it("a story can be shared with close friends only; posts and the default stay public", async () => {
  wrap(<Composer userId="u1" />);
  expect(screen.queryByLabelText(/Close friends only/)).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: /STORY/ }));
  fireEvent.click(screen.getByLabelText(/Close friends only/));
  const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
  fireEvent.click(await screen.findByRole("button", { name: "SHARE STORY" }));
  await waitFor(() => expect(h.createPost).toHaveBeenCalled());
  expect(h.createPost.mock.calls[0][0].data).toMatchObject({ kind: "story", audience: "friends" });
});
