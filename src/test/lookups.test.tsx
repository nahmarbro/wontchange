import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ asks: [] as { table: string; ids: string[] }[], rows: {} as Record<string, Record<string, unknown>[]>, signs: 0, getUser: vi.fn(), heard: [] as ((e: string, s: unknown) => void)[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => ({ select: () => ({ in: (col: string, ids: string[]) => {
    h.asks.push({ table, ids });
    const answer = Promise.resolve({ data: (h.rows[table] ?? []).filter((r) => ids.includes(r[col] as string)).slice(0, 1000), error: null });
    return Object.assign(answer, { order: () => answer });
  } }) }),
  storage: { from: () => ({ createSignedUrls: async (paths: string[]) => { h.signs += 1; return { data: paths.map((path) => ({ path, signedUrl: path.includes("gone") ? null : `https://cdn/${path}` })) }; } }) },
  auth: { getUser: h.getUser, onAuthStateChange: (f: (e: string, s: unknown) => void) => { h.heard.push(f); return { data: { subscription: { unsubscribe: () => undefined } } }; } },
} }));
import { badgeLogo, postCounts, postLikes, postPhotos } from "@/lib/post-lookups";
import { useUser } from "@/lib/session";

beforeEach(() => { h.asks = []; h.rows = {}; h.signs = 0; h.heard = []; });

it("asks for sixty posts' likes at once and gives each its own", async () => {
  h.rows["likes"] = [{ post_id: "p1", user_id: "a" }, { post_id: "p1", user_id: "b" }, { post_id: "p2", user_id: "a" }];
  const all = await Promise.all([postLikes("p1"), ...Array.from({ length: 59 }, (_, i) => postLikes(`p${i + 2}`)), postLikes("p1")]);
  expect(h.asks).toHaveLength(1);
  expect(all[0]).toEqual(["a", "b"]); expect(all[60]).toEqual(["a", "b"]); expect(all[1]).toEqual(["a"]); expect(all[2]).toBeUndefined();
});

it("never counts likes short when there are too many for one answer", async () => {
  h.rows["likes"] = ["x", "y"].flatMap((p) => Array.from({ length: 700 }, (_, i) => ({ post_id: p, user_id: `u${i}` })));
  const [x, y] = await Promise.all([postLikes("x"), postLikes("y")]);
  expect([x!.length, y!.length]).toEqual([700, 700]);
});

it("opens every post's extra photos in one go, in order", async () => {
  h.rows["wc62_post_media"] = [{ post_id: "p1", storage_path: "1" }, { post_id: "p2", storage_path: "x" }, { post_id: "p1", storage_path: "2" }, { post_id: "p1", storage_path: "gone" }];
  expect(await Promise.all([postPhotos("p1"), postPhotos("p2"), postPhotos("p3")])).toEqual([["https://cdn/1", "https://cdn/2"], ["https://cdn/x"], undefined]);
  expect([h.asks.length, h.signs]).toEqual([1, 1]);
});

it("counts a whole screen's comments and ratings with one request each", async () => {
  h.rows["post_comments"] = [{ post_id: "p1" }, { post_id: "p1" }];
  h.rows["wc3_ratings"] = [{ post_id: "p1", score: 10 }, { post_id: "p1", score: 7 }, { post_id: "p2", score: 4 }];
  expect(await Promise.all(["p1", "p2", "p3"].map((id) => postCounts(id)))).toEqual([{ comments: 2, ratings: 2, average: 8.5 }, { comments: 0, ratings: 1, average: 4 }, { comments: 0, ratings: 0, average: 0 }]);
  expect(h.asks.map((a) => a.table).sort()).toEqual(["post_comments", "wc3_ratings"]);
});

it("tells a missing verification logo from one that wouldn't open", async () => {
  h.rows["wc63_verification_badges"] = [{ user_id: "a", storage_path: "logo" }, { user_id: "b", storage_path: "gone" }, { user_id: "d", storage_path: "off", hidden: true }, { user_id: "e", storage_path: null }];
  expect(await Promise.all(["a", "b", "c", "d", "e"].map((id) => badgeLogo(id)))).toEqual(["https://cdn/logo", "failed", undefined, "basic", undefined]);
});

it("asks who is signed in once for the whole page, and again after signing out", async () => {
  h.getUser.mockResolvedValue({ data: { user: { id: "me" } }, error: null });
  const Who = () => <i>{useUser().user?.id ?? "nobody"}</i>;
  const page = render(<><Who /><Who /><Who /></>);
  expect(await screen.findAllByText("me")).toHaveLength(3);
  expect(h.getUser).toHaveBeenCalledTimes(1);
  act(() => h.heard.forEach((f) => f("SIGNED_OUT", null)));
  expect(screen.getAllByText("nobody")).toHaveLength(3);
  page.unmount();
  h.getUser.mockResolvedValue({ data: { user: null }, error: null });
  render(<Who />);
  await act(async () => undefined);
  expect(screen.getByText("nobody")).toBeTruthy();
  expect(h.getUser).toHaveBeenCalledTimes(2);
});
