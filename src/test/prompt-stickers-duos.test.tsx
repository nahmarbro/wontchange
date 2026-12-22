import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ today: vi.fn(), answer: vi.fn(), del: vi.fn(), stickers: vi.fn(), add: vi.fn(), remove: vi.fn(), duo: vi.fn(), requests: vi.fn(), ask: vi.fn(), reply: vi.fn(), end: vi.fn(), rpc: vi.fn(), upload: vi.fn(), rows: [] as unknown[] }));
vi.mock("@/lib/daily-question.functions", () => ({ getDailyAnswers: h.today, answerDaily: h.answer, deleteDailyAnswer: h.del }));
vi.mock("@/lib/stickers.functions", () => ({ getStickers: h.stickers, addSticker: h.add, removeSticker: h.remove }));
vi.mock("@/lib/duos.functions", () => ({ getDuo: h.duo, getDuoRequests: h.requests, askDuo: h.ask, replyDuo: h.reply, endDuo: h.end }));
vi.mock("@/lib/minds.functions", () => ({ getProfileMinds: vi.fn(), savePin: vi.fn() }));
vi.mock("@/lib/posts.functions", () => ({ reportContent: vi.fn() }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: h.rpc, storage: { from: () => ({ upload: h.upload }) },
    from: () => { const b: Record<string, unknown> = {}; for (const k of ["select", "eq", "order", "limit"]) b[k] = () => b; b.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: h.rows, error: null }).then(f); return b; },
  },
}));

import { DailyQuestion } from "@/components/DailyQuestion";
import { DuoRequests, StartDuo } from "@/components/Duos";
import { StickerChips, StickersPanel } from "@/components/Stickers";
import { QUESTIONS, questionFor } from "@/lib/daily-question";

const me = "11111111-1111-4111-8111-111111111111";
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
beforeEach(() => {
  for (const f of [h.answer, h.del, h.add, h.remove, h.ask, h.reply, h.end]) f.mockReset().mockResolvedValue({ ok: true });
  h.duo.mockReset().mockResolvedValue(null); h.requests.mockReset().mockResolvedValue([]); h.stickers.mockReset().mockResolvedValue([]);
  h.rpc.mockReset().mockResolvedValue({ data: [], error: null }); h.upload.mockReset().mockResolvedValue({ error: null }); h.rows = [];
});

it("gives everyone the same question for the day and a new one the next", () => {
  expect(questionFor("2026-12-22")).toBe(questionFor("2026-12-22"));
  expect(questionFor("2026-12-22")).not.toBe(questionFor("2026-12-23"));
  expect(new Set(QUESTIONS).size).toBe(QUESTIONS.length);
});

it("hides answers until you post yours, then shows them", async () => {
  h.today.mockResolvedValueOnce({ day: "2026-12-22", count: 2, mine: null, answers: null });
  h.today.mockResolvedValue({ day: "2026-12-22", count: 3, mine: { id: "a", body: "mine" }, answers: [{ id: "b", body: "theirs", author: { id: "x", username: "nova", display_name: "", avatar_url: null } }] });
  wrap(<DailyQuestion userId={me} />);
  expect(await screen.findByText("2 answers hidden until you post yours")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: " mine " } });
  fireEvent.click(screen.getByText("ANSWER"));
  await waitFor(() => expect(h.answer).toHaveBeenCalledWith({ data: { day: "2026-12-22", body: "mine" } }));
  expect(await screen.findByText("theirs")).toBeInTheDocument();
});

it("leaves the feed alone if the question can't load", async () => {
  h.today.mockReset().mockRejectedValue(new Error("down"));
  const { container } = wrap(<DailyQuestion userId={me} />);
  await waitFor(() => expect(h.today).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(container).toBeEmptyDOMElement();
});

it("shows a group's own reactions and toggles yours", async () => {
  h.stickers.mockResolvedValue([{ id: "s1", name: "Goat", url: "https://x/g.png", canRemove: false }]);
  h.rows = [{ message_id: "m1", sticker_id: "s1", user_id: me }, { message_id: "m1", sticker_id: "s1", user_id: "x" }];
  wrap(<StickerChips chatId="c" messageId="m1" userId={me} />);
  const chip = await screen.findByRole("button", { name: "Goat 2" });
  expect(chip).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(chip);
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc69_sticker_react", { p_message: "m1", p_sticker: "s1", p_on: false }));
});

it("uploads a new reaction to your own folder and refuses other file types", async () => {
  wrap(<StickersPanel chatId="c" userId={me} pill="" />);
  const file = screen.getByLabelText("Choose a reaction picture");
  expect(file).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Reaction name"), { target: { value: "Goat" } });
  fireEvent.change(file, { target: { files: [new File(["x"], "a.svg", { type: "image/svg+xml" })] } });
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a JPG, PNG or GIF.");
  expect(h.upload).not.toHaveBeenCalled();
  fireEvent.change(file, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
  await waitFor(() => expect(h.add).toHaveBeenCalled());
  expect(h.add.mock.calls[0]![0].data).toMatchObject({ chatId: "c", name: "Goat", photoPath: expect.stringMatching(new RegExp(`^${me}/.+\\.png$`)) });
});

it("asks a friend to be a duo, and only the person asked can say yes", async () => {
  h.rpc.mockResolvedValue({ data: [{ id: "f1", username: "nova" }], error: null });
  h.requests.mockResolvedValue([{ id: "d1", name: "Twins", mine: false, username: "juno" }, { id: "d2", name: "Pals", mine: true, username: "dex" }]);
  wrap(<><StartDuo userId={me} /><DuoRequests userId={me} /></>);
  fireEvent.click(await screen.findByText("Start a duo"));
  fireEvent.click(await screen.findByText("@nova"));
  fireEvent.change(screen.getByLabelText("Duo name"), { target: { value: "Night shift" } });
  fireEvent.click(screen.getByText("ASK THEM"));
  await waitFor(() => expect(h.ask).toHaveBeenCalledWith({ data: { friendId: "f1", name: "Night shift" } }));
  expect(await screen.findAllByText("YES")).toHaveLength(1);
  fireEvent.click(screen.getByText("YES"));
  await waitFor(() => expect(h.reply).toHaveBeenCalledWith({ data: { id: "d1", yes: true } }));
});

it("keeps two database mistakes from coming back", () => {
  const sql = Object.fromEntries(readdirSync("src/lib").filter((f) => /^(minds|eras-and-quotes|prompt-stickers-duos)\.sql$/.test(f)).map((f) => [f, readFileSync(`src/lib/${f}`, "utf8")]));
  expect(Object.keys(sql)).toHaveLength(3);
  // A main key made only of links took the feed down.
  for (const text of Object.values(sql)) expect(text).not.toMatch(/^\s*primary key \(/m);
  // wc3_are_blocked() always says "no" to the server, so only functions that use the signed-in person may call it.
  for (const text of Object.values(sql)) for (const body of text.split("create or replace function").slice(1)) if (/public\.wc3_are_blocked\(/.test(body)) expect(body).toContain("auth.uid()");
});
