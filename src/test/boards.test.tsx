import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SaveToBoard } from "@/components/SaveToBoard";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  createBoard: vi.fn(),
  boards: [] as unknown[],
  saved: [] as unknown[],
}));
vi.mock("@/lib/boards.functions", () => ({ createBoard: mocks.createBoard, getBoardPosts: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) => {
      const result = () => ({ data: table === "wc65_boards" ? mocks.boards : mocks.saved, error: null });
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "order", "limit"]) b[k] = () => b;
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
      return b;
    },
  },
}));

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SaveToBoard postId="p1" /></QueryClientProvider>);

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.createBoard.mockReset().mockResolvedValue({ id: "b9" });
  mocks.boards = [{ id: "b1", name: "Fits" }, { id: "b2", name: "Shoes" }];
  mocks.saved = [{ board_id: "b1" }];
});

it("loads nothing until the picker is opened, then marks the boards that already hold the post", async () => {
  show();
  expect(screen.queryByRole("group", { name: "Save to a board" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
  expect(await screen.findByRole("button", { name: /Fits/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /Shoes/ })).toHaveAttribute("aria-pressed", "false");
});

it("saves and removes through the checked database function", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
  fireEvent.click(await screen.findByRole("button", { name: /Shoes/ }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_board_save", { p_board: "b2", p_post: "p1", p_on: true }));
  fireEvent.click(screen.getByRole("button", { name: /Fits/ }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_board_save", { p_board: "b1", p_post: "p1", p_on: false }));
});

it("creates a board through the safety-checked server function and saves the post into it", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
  await screen.findByRole("button", { name: /Fits/ });
  fireEvent.change(screen.getByLabelText("New board name"), { target: { value: "Summer" } });
  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  await waitFor(() => expect(mocks.createBoard).toHaveBeenCalledWith({ data: { name: "Summer" } }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_board_save", { p_board: "b9", p_post: "p1", p_on: true }));
});

it("shows the refusal when a board name is blocked and does not save", async () => {
  mocks.createBoard.mockRejectedValue(new Error("That name isn't allowed."));
  show();
  fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
  await screen.findByRole("button", { name: /Fits/ });
  fireEvent.change(screen.getByLabelText("New board name"), { target: { value: "bad" } });
  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That name isn't allowed.");
  expect(mocks.rpc).not.toHaveBeenCalled();
});
