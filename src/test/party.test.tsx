import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act as step, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), open: vi.fn(), ask: vi.fn() }));
vi.mock("@/components/useLiveRoom", () => ({ liveRpc: h.rpc, liveAvatar: (p: string | null) => p }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "https://files/x.mp3" } }) }) }, from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }) }) } }));
vi.mock("@/lib/party.functions", () => ({ askHotSeat: h.ask }));
vi.mock("@/lib/radio-players", () => ({ openPlayer: h.open }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { GameCard, HypeMeter, StartGames, StreakTag, Streaks, type PartyHandle } from "@/components/Party";
import type { LivePerson } from "@/lib/live";
import { secondsLeft, wonBy, type PartyGame, type PartyState } from "@/lib/live-party";

const mar = { id: "me", username: "mar" }, kiko = { id: "k", username: "kiko" }, noor = { id: "n", username: "noor" };
const base = { id: "g", round: 1, rounds: 1, began: 0, ends: Date.now() + 60_000, players: [mar, kiko, noor], playing: true, winners: null };
const party = (game: PartyGame | null, data: Partial<PartyState> = {}) => ({ liveId: "live", skew: { current: 0 }, data: { now: 0, lead: false, hype: null, streaks: {}, game, ...data }, act: vi.fn(), start: vi.fn(), ask: vi.fn(async () => true), hypeOn: vi.fn(), tap: vi.fn() }) as unknown as PartyHandle;
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
beforeEach(() => { h.rpc.mockReset(); h.open.mockReset().mockReturnValue({ play: vi.fn(), pause: vi.fn(), seek: vi.fn(), volume: vi.fn(), at: vi.fn(), close: vi.fn() }); });
afterEach(cleanup);

it("shows your word and lets you hide it, and only votes for other people", () => {
  const game = { ...base, kind: "imposter", phase: "vote", card: { word: "Skatepark" }, voted: 1, mine: null } as PartyGame, p = party(game);
  wrap(<GameCard party={p} userId="me" />);
  fireEvent.click(screen.getByText("Skatepark"));
  expect(screen.queryByText("Skatepark")).toBeNull();
  expect(screen.queryByText("@mar")).toBeNull();
  fireEvent.click(screen.getByText("@kiko"));
  expect(p.act).toHaveBeenCalledWith("vote", "k");
  expect(screen.queryByText("Stop the game")).toBeNull();
});

it("tells the imposter, and gives people watching no card", () => {
  wrap(<GameCard party={party({ ...base, kind: "imposter", phase: "talk", card: { imposter: true }, voted: 0, mine: null } as PartyGame)} userId="me" />);
  expect(screen.getByText("You're the imposter")).toBeInTheDocument();
  cleanup();
  wrap(<GameCard party={party({ ...base, playing: false, kind: "imposter", phase: "talk", card: null, voted: 0, mine: null } as PartyGame)} userId="x" />);
  expect(screen.getByText("One person up there never got the word.")).toBeInTheDocument();
});

it("lets chat ask the hot seat, but not the person in it", () => {
  const game = { ...base, kind: "hotseat", phase: "seat", seat: kiko, ask: { body: "Worst fit?", by: "noor" }, mine: null, real: 2, cap: 1, waiting: 0 } as PartyGame, p = party(game);
  wrap(<GameCard party={p} userId="me" />);
  fireEvent.change(screen.getByLabelText("Ask @kiko something"), { target: { value: "Best fit?" } });
  fireEvent.click(screen.getByText("Ask"));
  fireEvent.click(screen.getByText(/Real answer/));
  expect(p.act).toHaveBeenCalledWith("real");
  cleanup();
  wrap(<GameCard party={party(game)} userId="k" />);
  expect(screen.getByText("You're in the hot seat")).toBeInTheDocument();
  expect(screen.queryByText(/Real answer/)).toBeNull();
});

it("plays the clip for guess the song and allows one try", async () => {
  const game = { ...base, kind: "guess", phase: "play", names: ["A", "B", "C", "D"], file: "x/1.mp3", mine: "B", scores: [] } as PartyGame;
  wrap(<GameCard party={party(game)} userId="me" />);
  await step(async () => { await Promise.resolve(); });
  expect(h.open).toHaveBeenCalledWith("library", "https://files/x.mp3", expect.any(HTMLElement), 0, expect.anything());
  expect(screen.getByText("A")).toBeDisabled();
});

it("lets the host start games once enough people are up, and pick two for an aux battle", () => {
  const people = [mar, kiko].map((p) => ({ user_id: p.id, username: p.username })) as LivePerson[], p = party(null, { lead: true });
  wrap(<StartGames party={p} stage={people} close={vi.fn()} onBoard={vi.fn()} />);
  expect(screen.getByText("Imposter").closest("button")).toBeDisabled();
  fireEvent.click(screen.getByText("Aux battle"));
  fireEvent.click(screen.getByText("@mar")); fireEvent.click(screen.getByText("@kiko"));
  fireEvent.click(screen.getByText("Start the battle"));
  expect(p.start).toHaveBeenCalledWith("aux", "me", "k");
  cleanup();
  wrap(<StartGames party={party(null)} stage={people} close={vi.fn()} onBoard={vi.fn()} />);
  expect(screen.queryByText("Imposter")).toBeNull();
});

it("goes off once when the hype meter fills, and not for people who come in later", () => {
  const p = party(null, { hype: { level: 90, burst: null } }), view = render(<HypeMeter party={p} />);
  fireEvent.click(screen.getByLabelText(/Tap for hype/));
  expect(p.tap).toHaveBeenCalled();
  const full = party(null, { hype: { level: 0, burst: Date.now() } });
  view.rerender(<HypeMeter party={full} />);
  expect(screen.getByText("HYPE")).toBeInTheDocument();
  cleanup();
  wrap(<HypeMeter party={full} />);
  expect(screen.queryByText("HYPE")).toBeNull();
});

it("shows the week's wins and how close you are to chrome", async () => {
  h.rpc.mockResolvedValue({ top: [{ id: "k", username: "kiko", avatar_url: null, wins: 3, streak: 2 }], hot: { id: "k", username: "kiko", streak: 7 }, me: { streak: 0, best: 1, wins: 4, week: 4, chrome: false } });
  wrap(<Streaks userId="me" />);
  expect(await screen.findByText("1 more win this week unlocks a chrome picture frame")).toBeInTheDocument();
  expect(screen.getByText("3 wins")).toBeInTheDocument();
  render(<StreakTag n={1} />); expect(screen.queryByLabelText(/in a row/)).toBeNull();
});

it("says who won in plain words", () => {
  expect(wonBy([])).toBe("Nobody won that one"); expect(wonBy([mar])).toBe("@mar won"); expect(wonBy([mar, kiko, noor])).toBe("@mar, @kiko and @noor won");
  expect(secondsLeft(5000, 1200)).toBe(4); expect(secondsLeft(0, 9)).toBe(0);
});
