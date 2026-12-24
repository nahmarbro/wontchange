import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BackstagePage } from "@/components/Backstage";
import { ModCrown } from "@/components/StaffPicks";
import { said, waiting, type Board } from "@/lib/backstage";

const h = vi.hoisted(() => ({ rpc: vi.fn(), queue: vi.fn(), act: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/lib/posts.functions", () => ({ getModQueue: h.queue, modAction: h.act }));
vi.mock("@/lib/posts", () => ({ pagedFeedQuery: () => ({ queryKey: ["feed"], initialPageParam: 0, getNextPageParam: () => undefined, queryFn: async () => [{ id: "fit", media_url: "x.jpg", media_type: "image", author: { username: "bo" } }] }) }));
vi.mock("@/components/PostCard", () => ({ MusicBar: () => null, PostMedia: () => <p>the photo</p> }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

const queue = { pending: [{ id: "p", caption: "held", created_at: "2026-12-24T03:00:00Z", author: { id: "b", username: "bo" } }], flags: [{ id: "f", user_id: "c", severity: "critical", reason: "bad", excerpt: "", created_at: "2026-12-24T05:00:00Z", person: { username: "cy", suspended: false } }], reports: [{ id: "r", post_id: null, profile_id: "d", reason: "spam", created_at: "2026-12-24T01:00:00Z" }], songs: [] };
const board = (more: Partial<Board> = {}): Board => ({ rank: 3, claims: [], reports: { r: "dee" }, servers: [], log: [{ id: "l", by: "mir", action: "suspend", about: "bo", detail: "", at: "2026-12-24T01:00:00Z" }], week: [], crown: { id: "m", username: "mir", n: 7 }, spotlight: null, ...more });
const answer = (b: Board | null) => { h.queue.mockResolvedValue(queue); h.rpc.mockImplementation(async (name: string) => ({ data: name === "wc92_board" ? b : name === "wc92_crown" ? b?.crown : null, error: null })); };
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("puts serious things first, then whoever has waited longest", () => {
  expect(waiting(queue, board()).map((i) => [i.kind, i.who])).toEqual([["flag", "cy"], ["report", "dee"], ["post", "bo"]]);
  expect(waiting(undefined, undefined)).toEqual([]);
  expect(said("suspend")).toBe("paused");
  expect(said("something_new")).toBe("something new");
});
it("asks you to take one before you can answer it, and shows who has the rest", async () => {
  answer(board({ claims: [{ kind: "report", id: "r", user_id: "other", username: "yutta" }] }));
  show(<BackstagePage userId="me" />);
  expect(await screen.findByText("@yutta has this one")).toBeTruthy();
  expect(screen.queryByText("Approve")).toBeNull();
  expect(screen.queryByText("the photo")).toBeNull();
  fireEvent.click(screen.getAllByText("I got this")[1]!);
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc92_claim", { p_kind: "post", p_item: "p", p_on: true }));
  cleanup();
  answer(board({ claims: [{ kind: "post", id: "p", user_id: "me", username: "me" }] }));
  show(<BackstagePage userId="me" />);
  fireEvent.click(await screen.findByText("Approve"));
  await waitFor(() => expect(h.act).toHaveBeenCalledWith({ data: { action: "approve_post", id: "p" } }));
});
it("shows nothing to somebody who isn't staff, and doesn't even ask for the queue", async () => {
  answer(null);
  show(<BackstagePage userId="me" />);
  expect(await screen.findByText("This part is for staff.")).toBeTruthy();
  expect(h.queue).not.toHaveBeenCalled();
});
it("picks a spotlight in two taps, and shows the crown and the log", async () => {
  answer(board());
  show(<BackstagePage userId="me" />);
  fireEvent.click(await screen.findByText("Spotlight"));
  fireEvent.click(await screen.findByRole("button", { name: "Post by @bo" }));
  expect(h.rpc).not.toHaveBeenCalledWith("wc92_pick", expect.anything());
  fireEvent.click(screen.getByText("Pick this one"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc92_pick", { p_post: "fit" }));
  fireEvent.click(screen.getByText("Mod of the week"));
  expect(screen.getByText("@mir")).toBeTruthy();
  fireEvent.click(screen.getByText("Who did what"));
  expect(screen.getByText(/paused/)).toBeTruthy();
});
it("puts the crown only on the winner's profile", async () => {
  answer(board());
  show(<><ModCrown userId="x" /><ModCrown userId="m" /></>);
  expect(await screen.findAllByText("Mod of the week")).toHaveLength(1);
});
