import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ eras: vi.fn(), mine: vi.fn(), save: vi.fn(), wear: vi.fn(), setPublic: vi.fn(), remove: vi.fn(), rpc: vi.fn(), tables: {} as Record<string, unknown[]> }));
vi.mock("@/lib/eras.functions", () => ({ getEras: h.eras, getMyEras: h.mine, saveEra: h.save, wearEra: h.wear, setEraPublic: h.setPublic, deleteEra: h.remove }));
vi.mock("@/lib/minds.functions", () => ({ getProfileMinds: vi.fn(), savePin: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: h.rpc,
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "in", "order", "limit"]) b[k] = () => b;
      b.then = (done: (v: unknown) => unknown) => Promise.resolve({ data: h.tables[table] ?? [], error: null }).then(done);
      return b;
    },
  },
}));

import { EraBanner, ErasRow } from "@/components/Eras";
import { wrapText } from "@/components/ProfileCard";
import { QuoteButton, QuotesPanel } from "@/components/QuoteWall";
import { qrCode } from "@/lib/qr";
import type { Era } from "@/lib/eras.functions";

const era = { id: "e1", name: "Red era", is_public: true, created_at: "2026-10-02T00:00:00Z", avatar_url: null, background_url: null, music_url: null, music_title: "", music_link: null, bg: "#300", fg: "#fff", card: "#300", accent: "#f00", style_accent: null, mood: null, layout: "grid" } as Era;
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
beforeEach(() => {
  for (const f of [h.save, h.wear, h.setPublic, h.remove]) f.mockReset().mockResolvedValue({ ok: true });
  h.eras.mockReset().mockResolvedValue([era]); h.mine.mockReset().mockResolvedValue([era]);
  h.rpc.mockReset().mockResolvedValue({ error: null });
  h.tables = {};
});

it("lets visitors look at an era but not save or change anything", async () => {
  const onView = vi.fn();
  wrap(<><ErasRow userId="u" own={false} viewing={null} onView={onView} /><EraBanner era={era} userId="u" own={false} onClose={vi.fn()} /></>);
  fireEvent.click(await screen.findByRole("button", { name: /Red era/ }));
  expect(onView).toHaveBeenCalledWith(era);
  expect(h.mine).not.toHaveBeenCalled();
  expect(screen.queryByText("Save this look")).toBeNull();
  expect(screen.queryByText("WEAR THIS")).toBeNull();
});

it("warns before replacing the current look and can save it first", async () => {
  h.wear.mockReturnValue(new Promise(() => {}));
  wrap(<EraBanner era={era} userId="u" own onClose={vi.fn()} />);
  fireEvent.click(screen.getByText("WEAR THIS"));
  expect(h.wear).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("SAVE CURRENT FIRST"));
  fireEvent.change(screen.getByLabelText("Era name"), { target: { value: "Blue era" } });
  fireEvent.click(screen.getByText("SAVE THIS LOOK"));
  await waitFor(() => expect(h.save).toHaveBeenCalledWith({ data: { name: "Blue era", isPublic: true } }));
  fireEvent.click(await screen.findByText("SWITCH NOW"));
  await waitFor(() => expect(h.wear).toHaveBeenCalledWith({ data: { id: "e1" } }));
});

it("shows the wall, and only offers to take down quotes you're allowed to", async () => {
  h.tables = {
    wc68_quotes: [{ message_id: "m1", saved_by: "a" }, { message_id: "m2", saved_by: "me" }, { message_id: "gone", saved_by: "me" }],
    wc3_messages: [{ id: "m1", body: "first", sender_id: "a", created_at: "2026-12-01T00:00:00Z" }, { id: "m2", body: "second", sender_id: "a", created_at: "2026-12-01T00:00:00Z" }],
    profiles: [{ id: "a", username: "nova" }],
  };
  wrap(<><QuotesPanel chatId="c" userId="me" canManage={false} /><QuoteButton chatId="c" messageId="m1" /><QuoteButton chatId="c" messageId="m9" /></>);
  expect(await screen.findByText("“first”")).toBeInTheDocument();
  expect(screen.getAllByText("Take down")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "On the quote wall" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Add to quote wall" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc68_quote", { p_message: "m9", p_on: true }));
});

it("fits card text and makes a square code for the longest profile link", () => {
  const measure = (t: string) => t.length;
  expect(wrapText(measure, "one two three four", 8, 2)).toEqual(["one two", "three…"]);
  expect(wrapText(measure, "abcdefghijkl", 5, 3)).toEqual(["abcde", "fghij", "kl"]);
  const code = qrCode("https://wontchange.senzsenz259.workers.dev/u/abcdefghijklmnopqrstuvwx");
  expect(code.every((row) => row.length === code.length)).toBe(true);
  expect(() => qrCode("x".repeat(200))).toThrow();
});

it("never makes a new table whose main key is only links to other tables", () => {
  // That is what took the feed down on 2026-12-22.
  expect(readFileSync("src/lib/eras-and-quotes.sql", "utf8")).not.toMatch(/primary key \(/);
});
