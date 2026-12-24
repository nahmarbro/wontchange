import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(), posts: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc, storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: p } }) }) } } }));
vi.mock("@/lib/boards.functions", () => ({ getPostsByIds: h.posts, createBoard: vi.fn() }));
vi.mock("@/components/PostCard", () => ({ PostCard: ({ post }: { post: { id: string } }) => <article>post {post.id}</article> }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, search, ...p }: { children: React.ReactNode; search?: { board?: string } }) => <a href={search?.board ?? "/"} aria-label={(p as Record<string, string>)["aria-label"]}>{children}</a> }));
import { BoardOpen, BoardShelf } from "@/components/BoardShelf";

const board = { id: "b1", name: "Winter", public: true, owner: "mar", username: "mar", avatar_url: null };
beforeEach(() => {
  h.posts.mockReset().mockImplementation(async ({ data }: { data: { ids: string[] } }) => data.ids.map((id) => ({ id, caption: id, media_url: null })));
  h.rpc.mockReset().mockImplementation(async (fn: string) => ({ data: fn === "wc83_boards" ? [{ ...board, count: 2, covers: ["p1", "p2"] }] : fn === "wc83_board" ? { ...board, posts: ["p1", "p2"] } : null, error: null }));
});
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

it("shows everybody's boards to people who aren't signed in", async () => {
  show(<BoardShelf viewer={null} empty="none" />);
  expect(await screen.findByLabelText("Winter, a board by @mar with 2 posts")).toHaveAttribute("href", "b1");
  expect(h.rpc).toHaveBeenCalledWith("wc83_boards", { p_owner: null });
});
it("lets only the owner hide or delete a board", async () => {
  const other = show(<BoardOpen id="b1" viewer="kuta" onDeleted={vi.fn()} />);
  expect(await screen.findByText("post p1")).toBeInTheDocument();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByText("Delete")).toBeNull();
  other.unmount();
  show(<BoardOpen id="b1" viewer="mar" onDeleted={vi.fn()} />);
  fireEvent.click(await screen.findByRole("switch", { name: "Everyone can see this board" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc83_board_public", { p_board: "b1", p_on: false }));
});
it("says so when a board is private or gone", async () => {
  h.rpc.mockResolvedValue({ data: null, error: null });
  show(<BoardOpen id="b1" viewer={null} onDeleted={vi.fn()} />);
  expect(await screen.findByText("This board is private or gone.")).toBeInTheDocument();
});
