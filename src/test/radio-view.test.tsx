import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), add: vi.fn(), open: vi.fn(), admin: vi.fn(), moderate: vi.fn() }));
vi.mock("@/components/useLiveRoom", () => ({ liveRpc: h.rpc }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }) }) } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.admin } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/radio-players", () => ({ openPlayer: h.open }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "me" } });
    return b;
  },
}));

import { RadioPanel, RadioTile, type RadioHandle } from "@/components/Radio";
import type { LiveState } from "@/lib/live";
import type { RadioState } from "@/lib/radio";
import { addRadioSong } from "@/lib/radio.functions";

const song = { id: "s1", source: "youtube", ref: "abcdefghi_1", title: "Night Bus", artist: "Somebody", cover: null, by: "kiko", started_at: 0, paused_at: null, skips: 0, my_skip: false } as const;
const base: RadioState = { on: true, now: 0, air: null, on_air: false, runs: false, lead: false, booth: false, can_add: true, aux: null, dj: null, who: "everyone", limit: 2, volume: 60, duck: true, vote_skip: true, hidden: false, air_ok: true, light: null, song, queue: [{ id: "q1", source: "soundcloud", title: "Chrome Hearts", artist: "", cover: null, by: "noor", mine: false, votes: 3, voted: false }] };
const live = { me: { role: "stage" }, host: { id: "h", username: "nova" }, stage: [{ user_id: "d", username: "dex" }], people: null } as unknown as LiveState;
const handle = (data: Partial<RadioState> = {}) => ({ liveId: "live", desk: { current: { decks: null, loaded: { a: null, b: null }, pads: new Set(), fade: 0, tell: null } }, data: { ...base, ...data }, skew: { current: 0 }, run: vi.fn(async () => true), add: vi.fn(async () => true), line: () => null }) as unknown as RadioHandle;
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
const panel = (radio: RadioHandle) => { wrap(<RadioPanel radio={radio} state={live} liveId="live" userId="me" onHorn={vi.fn()} />); return radio; };
const player = { play: vi.fn(), pause: vi.fn(), seek: vi.fn(), volume: vi.fn(), at: vi.fn(async () => null), close: vi.fn() };
beforeEach(() => { h.open.mockReset().mockReturnValue(player); h.rpc.mockReset().mockResolvedValue({ lives: [] }); h.admin.mockReset().mockResolvedValue({ data: true, error: null }); h.moderate.mockReset().mockResolvedValue({ allowed: true, needsReview: false }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("plays the song on this phone, and stops when you turn it off for yourself", () => {
  wrap(<RadioTile radio={handle()} mini={false} onOpen={vi.fn()} />);
  expect(h.open).toHaveBeenCalledWith("youtube", "abcdefghi_1", expect.any(HTMLElement), expect.any(Number), expect.anything());
  expect(screen.getByText("Picked by @kiko")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Turn the radio off for me"));
  expect(player.close).toHaveBeenCalled();
});

it("never plays Spotify for people: each person gets Spotify's own player", () => {
  wrap(<RadioTile radio={handle({ song: { ...song, source: "spotify", ref: "https://open.spotify.com/track/abc123" } })} mini={false} onOpen={vi.fn()} />);
  expect(h.open).not.toHaveBeenCalled();
  expect(screen.getByTitle("Spotify")).toHaveAttribute("src", "https://open.spotify.com/embed/track/abc123");
});

it("gives everyone songs and votes, but no DJ settings or booth", () => {
  const radio = panel(handle());
  fireEvent.click(screen.getByLabelText("Vote for Chrome Hearts"));
  expect(radio.run).toHaveBeenCalledWith("wc95_tap", { p_song: "q1", p_kind: "up", p_on: true });
  expect(screen.queryByText("DJ settings")).toBeNull();
  expect(screen.queryByText("The booth")).toBeNull();
  expect(screen.queryByLabelText("Play Chrome Hearts now")).toBeNull();
});

it("lets the host pick a DJ and who can add songs", () => {
  const radio = panel(handle({ runs: true, lead: true }));
  fireEvent.click(screen.getByText("DJ settings"));
  fireEvent.click(screen.getByText("@dex"));
  expect(radio.run).toHaveBeenCalledWith("wc95_set", { p_live: "live", p: { dj: "d" } });
  fireEvent.click(screen.getByText("Just the DJ"));
  expect(radio.run).toHaveBeenCalledWith("wc95_set", { p_live: "live", p: { who: "dj" } });
  expect(screen.queryByText("The booth")).toBeNull();
});

it("opens the booth's decks only for whoever has the aux", () => {
  panel(handle({ runs: true, lead: true, booth: true, aux: { id: "other", username: "change" } }));
  fireEvent.click(screen.getByText("The booth"));
  expect(screen.getByText("@change has the aux.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Crossfade")).toBeNull();
  cleanup();
  const radio = panel(handle({ runs: true, lead: true, booth: true, aux: { id: "me", username: "mar" } }));
  fireEvent.click(screen.getByText("The booth"));
  expect(screen.getByLabelText("Crossfade")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Play to every live"));
  expect(radio.run).toHaveBeenCalledWith("wc95_booth", { p_live: "live", p_aux: null, p_air: true });
});

it("checks a pasted link with the site itself, and its title with moderation, before adding it", async () => {
  const liveId = "33333333-3333-4333-8333-333333333333", net = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ title: "Night  Bus", author_name: "Somebody", thumbnail_url: "https://evil.example/x.jpg" }) }));
  vi.stubGlobal("fetch", net);
  await addRadioSong({ data: { liveId, song: { link: "https://youtu.be/abcdefghi_1" } } });
  expect(h.moderate).toHaveBeenCalledWith("[SONG TITLE] Night Bus by Somebody");
  expect(h.admin).toHaveBeenLastCalledWith("wc95_add", { p_user: "me", p_live: liveId, p_source: "youtube", p_ref: "abcdefghi_1", p_title: "Night Bus", p_artist: "Somebody", p_cover: null });
  net.mockClear();
  await expect(addRadioSong({ data: { liveId, song: { link: "https://evil.example/song" } } })).rejects.toThrow("Paste a link");
  h.admin.mockResolvedValue({ data: false, error: null });
  await expect(addRadioSong({ data: { liveId, song: { link: "https://youtu.be/abcdefghi_1" } } })).rejects.toThrow("can't add songs");
  await waitFor(() => expect(net).not.toHaveBeenCalled());
});

it("waits quietly while a game plays its own music", () => {
  wrap(<RadioTile radio={handle()} mini={false} hush onOpen={vi.fn()} />);
  expect(h.open).not.toHaveBeenCalled();
  expect(screen.getByText("Waiting for the game to finish")).toBeInTheDocument();
});
