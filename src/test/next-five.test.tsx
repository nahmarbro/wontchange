import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ME = "10000000-0000-4000-8000-000000000001", ID = "50000000-0000-4000-8000-000000000001";
const h = vi.hoisted(() => ({ rpc: vi.fn(), db: vi.fn(), moderate: vi.fn(), update: vi.fn(), remove: vi.fn(async () => ({})), suspended: false, wins: [] as unknown[] }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "10000000-0000-4000-8000-000000000001", supabase: { rpc: h.rpc } } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  rpc: h.db, storage: { from: (bucket: string) => ({ remove: (paths: string[]) => (h.remove as (...a: unknown[]) => unknown)(bucket, paths) }) },
  from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { suspended: h.suspended }, error: null }) }) }), update: (row: unknown) => ({ eq: async (_c: string, id: string) => { h.update(table, row, id); return { error: null }; } }) }),
} }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/fit.functions", () => ({ getFitWins: async () => h.wins, getFitOfWeek: async () => ({ board: [], recent: [] }) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>, useNavigate: () => vi.fn() }));

import { CHAT_GONE, DeleteGroup } from "@/components/DeleteGroup";
import { ChampionTag, isChampion } from "@/components/FitCrown";
import { ServerEvents } from "@/components/ServerEvents";
import { ThemePicker } from "@/components/ThemePicker";
import { recentWeekStarts } from "@/lib/fit";
import { contrast } from "@/lib/readable-colors";
import { planServerEvent } from "@/lib/server-events.functions";
import type { Server } from "@/lib/servers";
import { THEMES } from "@/lib/themes";
import { saveTheme } from "@/lib/themes.functions";

const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const server = (more: Partial<Server> = {}): Server => ({ id: ID, slug: "skate", name: "Skate", about: "", rules: "", color: "#8dff6e", rank: 1, joined: true, muted_until: null, members: 2, channels: [], people: [], banned: null, ...more });
const event = (more = {}) => ({ id: "e1", title: "Album night", kind: "party", song: null, starts_at: new Date(Date.now() + 86_400_000).toISOString(), host: { id: "bo", username: "bo", name: "Bo", avatar_url: null }, going: 2, joined: false, mine: false, can_cancel: false, ...more });
const soon = () => new Date(Date.now() + 3_600_000).toISOString();
beforeEach(() => { h.rpc.mockResolvedValue({ data: [], error: null }); h.db.mockResolvedValue({ data: null, error: null }); h.moderate.mockResolvedValue({ allowed: true, needsReview: false, severity: "none", categories: [], reason: "" }); h.suspended = false; });
afterEach(() => { cleanup(); for (const f of [h.rpc, h.db, h.moderate, h.update, h.remove]) f.mockClear(); });

it("members can ask for a reminder, and can't plan or cancel", async () => {
  h.rpc.mockResolvedValue({ data: [event()], error: null });
  show(<ServerEvents server={server()} userId={ME} />);
  fireEvent.click(await screen.findByRole("button", { name: "Remind me" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc95_event_join", { p_event: "e1", p_on: true }));
  expect(screen.getByText("2 people coming")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Plan one" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel Album night" })).toBeNull();
});
it("shows nothing to a member when nothing is planned, and what's on now without a reminder button", async () => {
  const empty = show(<ServerEvents server={server()} userId={ME} />);
  await waitFor(() => expect(h.rpc).toHaveBeenCalled());
  expect(empty.container.textContent).toBe("");
  cleanup();
  h.rpc.mockResolvedValue({ data: [event({ kind: "live", starts_at: new Date(Date.now() - 60_000).toISOString() })], error: null });
  show(<ServerEvents server={server({ rank: 2 })} userId={ME} />);
  expect(await screen.findByText("Now")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to lives" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Remind me" })).toBeNull();
  expect(screen.getByRole("button", { name: "Plan one" })).toBeTruthy();
});
it("checks who can plan before the safety check, and the safety check before saving", async () => {
  const data = { server: ID, title: "Album night", kind: "party" as const, song: "https://open.spotify.com/track/abc", at: soon() };
  await planServerEvent({ data });
  expect(h.db.mock.calls.map((c) => c[0])).toEqual(["wc95_may_plan", "wc95_event_add"]);
  expect(h.db.mock.calls[1]![1]).toMatchObject({ p_user: ME, p_song: "https://open.spotify.com/track/abc" });
  h.db.mockClear();
  await expect(planServerEvent({ data: { ...data, song: "https://evil.test/x" } })).rejects.toThrow("SoundCloud or Spotify");
  expect(h.db).not.toHaveBeenCalled();
  h.moderate.mockResolvedValueOnce({ allowed: false, needsReview: false, severity: "high", categories: ["hate"], reason: "" });
  await expect(planServerEvent({ data })).rejects.toThrow();
  expect(h.db).not.toHaveBeenCalledWith("wc95_event_add", expect.anything());
});

it("a group is only deleted after typing its name, and its files go too", async () => {
  h.rpc.mockResolvedValue({ data: [{ bucket: "wc3-voice", path: "a/b/c.webm" }, { bucket: "avatars", path: "me/face.png" }], error: null });
  const gone = vi.fn();
  window.addEventListener(CHAT_GONE, gone);
  show(<DeleteGroup chatId={ID} title="Crew" pill="" />);
  fireEvent.click(screen.getByRole("button", { name: "Delete this group for everyone" }));
  const go = screen.getByRole("button", { name: "Delete for everyone" });
  expect(go).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Crew" } });
  fireEvent.click(go);
  await waitFor(() => expect(gone).toHaveBeenCalledTimes(1));
  expect(h.rpc).toHaveBeenCalledWith("wc95_delete_group", { p_chat: ID, p_title: "Crew" });
  expect(h.remove.mock.calls).toEqual([["wc3-voice", ["a/b/c.webm"]]]);
  window.removeEventListener(CHAT_GONE, gone);
});

it("every theme is easy to read", () => {
  for (const t of THEMES) for (const behind of [t.bg, t.card]) expect(contrast(t.fg, behind), `${t.name} on ${behind}`).toBeGreaterThanOrEqual(4.5);
  expect(new Set(THEMES.map((t) => t.name)).size).toBe(THEMES.length);
});
it("one tap changes only your own colors", async () => {
  const c = THEMES[0]!;
  show(<ThemePicker now={{ bg: c.bg, fg: c.fg, accent: c.accent, card: c.card, buttons: null }} scheme={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Themes" }));
  expect(screen.getByRole("button", { name: "Classic" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Gold" }));
  await waitFor(() => expect(h.update).toHaveBeenCalledTimes(3));
  expect(h.update.mock.calls[0]).toEqual(["profiles", { theme_bg: "#050507", theme_fg: "#f6f1e6", theme_accent: "#ffc21a", theme_card: "#17171a" }, ME]);
  expect(h.update.mock.calls.every((x) => x[2] === ME)).toBe(true);
  h.update.mockClear(); h.suspended = true;
  await expect(saveTheme({ data: { bg: c.bg, fg: c.fg, accent: c.accent, card: c.card, buttons: null } })).rejects.toThrow();
  expect(h.update).not.toHaveBeenCalled();
});

it("last week's winner wears the tag until the next one", async () => {
  const win = (weekStart: string) => ({ weekStart, userId: "w", username: "w", postId: null, average: 9, total: 4, number: 1 });
  expect(isChampion([win("2026-12-14")], new Date("2026-12-24T12:00:00Z"))).toBe(true);
  expect(isChampion([win("2026-12-14")], new Date("2026-12-28T00:00:01Z"))).toBe(false);
  h.wins = [win(recentWeekStarts(new Date(), 1)[0]!)];
  show(<><ChampionTag userId="w" /><ChampionTag userId="x" /></>);
  expect(await screen.findAllByText("This week's best fit")).toHaveLength(1);
});
