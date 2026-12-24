import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), db: vi.fn(), moderate: vi.fn(), remove: vi.fn(async () => ({})), read: vi.fn(async () => ["picture"]), nav: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: ME } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.db, storage: { from: () => ({ remove: h.remove, createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://x.test/${path}` })) }) }) } } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/chat-background-review.server", () => ({ readBackgroundForReview: h.read }));
vi.mock("@/components/OwnerName", () => ({ OwnerName: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, params }: { children: React.ReactNode; params?: { slug?: string } }) => <a href={`/${params?.slug ?? ""}`}>{children}</a>, useNavigate: () => h.nav }));

import { MemberRow, ServerRoom } from "@/components/ServerRoom";
import { ServersPage } from "@/components/Servers";
import { carriesOn, channelName, joinPages, songIn, type Server, type ServerMember, type ServerMessage } from "@/lib/servers";
import { readServer, saveServer, sayInServer } from "@/lib/servers.functions";

const ME = "10000000-0000-4000-8000-000000000001", CH = "c0000000-0000-4000-8000-000000000001", ID = "50000000-0000-4000-8000-000000000001";
const PHOTO = `${ME}/20000000-0000-4000-8000-000000000001.jpg`;
const who = (id: string) => ({ id, username: id, name: id, avatar_url: null });
const msg = (id: string, by = "bo", at = "2026-12-24T10:00:00Z", more: Partial<ServerMessage> = {}): ServerMessage => ({ id, at, by: who(by), body: id, photo: null, hearts: 0, loved: false, mine: false, can_remove: false, reply: null, ...more });
const server = (more: Partial<Server> = {}): Server => ({ id: ID, slug: "skate", name: "Skate", about: "Boards", rules: "Be kind.", color: "#8dff6e", rank: 1, joined: true, muted_until: null, members: 2, channels: [{ id: CH, name: "talk", kind: "talk" }], people: [], banned: null, ...more });
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const db = (all: Record<string, unknown>) => h.db.mockImplementation(async (name: string) => ({ data: name in all ? all[name] : null, error: null }));
const fine = { allowed: true, needsReview: false, severity: "none", categories: [], reason: "" };
beforeEach(() => { h.moderate.mockResolvedValue(fine); });
afterEach(() => { cleanup(); for (const f of [h.rpc, h.db, h.moderate, h.remove, h.nav]) f.mockClear(); });

it("finds a song link, and leaves other links as plain words", () => {
  expect(songIn("listen https://open.spotify.com/track/abc now")).toEqual({ link: { provider: "spotify", url: "https://open.spotify.com/track/abc" }, words: "listen  now" });
  expect(songIn("go to https://evil.test/x").link).toBeNull();
  expect(channelName(" Rate My Fit!! ")).toBe("rate-my-fit");
});
it("puts pages together without doubles, and groups somebody's messages in a row", () => {
  expect(joinPages([msg("a"), msg("b")], [msg("b"), msg("c")]).map((m) => m.id)).toEqual(["a", "b", "c"]);
  expect(carriesOn(msg("a"), msg("b", "bo", "2026-12-24T10:04:00Z"))).toBe(true);
  expect(carriesOn(msg("a"), msg("b", "bo", "2026-12-24T10:06:00Z"))).toBe(false);
  expect(carriesOn(msg("a"), msg("b", "cy"))).toBe(false);
});

it("checks who can post before the safety check, and the safety check before saving", async () => {
  db({ wc91_say: "new" });
  expect(await sayInServer({ data: { channel: CH, body: " hi ", photo: null, reply: null } })).toEqual({ id: "new" });
  expect(h.db.mock.calls.map((c) => c[0])).toEqual(["wc91_may_say", "wc91_say"]);
  expect(h.db).toHaveBeenLastCalledWith("wc91_say", { p_user: ME, p_channel: CH, p_body: "hi", p_path: null, p_reply: null });
  h.db.mockClear(); h.moderate.mockClear();
  h.db.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "You're muted here right now" } });
  await expect(sayInServer({ data: { channel: CH, body: "hi", photo: null, reply: null } })).rejects.toThrow("muted");
  expect(h.moderate).not.toHaveBeenCalled();
  db({}); h.db.mockClear();
  h.moderate.mockResolvedValueOnce({ ...fine, allowed: false, severity: "serious", categories: ["hate"] });
  await expect(sayInServer({ data: { channel: CH, body: "bad", photo: null, reply: null } })).rejects.toThrow();
  expect(h.db).not.toHaveBeenCalledWith("wc91_say", expect.anything());
});
it("never lets an unchecked photo in, or somebody else's, and cleans up after itself", async () => {
  db({ wc72_path_used: false, wc91_photo_used: false });
  h.moderate.mockResolvedValueOnce({ ...fine, needsReview: true });
  await expect(sayInServer({ data: { channel: CH, body: "", photo: PHOTO, reply: null } })).rejects.toThrow("safety-check");
  expect(h.remove).toHaveBeenCalledWith([PHOTO]);
  expect(h.db).not.toHaveBeenCalledWith("wc91_say", expect.anything());
  h.remove.mockClear();
  await expect(sayInServer({ data: { channel: CH, body: "", photo: PHOTO.replace("1000", "9000"), reply: null } })).rejects.toThrow("belong");
  db({ wc72_path_used: false, wc91_photo_used: true });
  await expect(sayInServer({ data: { channel: CH, body: "", photo: PHOTO, reply: null } })).rejects.toThrow("again");
  expect(h.remove).not.toHaveBeenCalled();
  await expect(sayInServer({ data: { channel: CH, body: " ", photo: null, reply: null } })).rejects.toThrow();
});
it("checks a server's name before anybody sees it, and signs photo links", async () => {
  db({ wc91_make: null });
  h.moderate.mockResolvedValueOnce({ ...fine, allowed: false });
  await expect(saveServer({ data: { name: "Bad", about: "", rules: "", color: "#ffd400" } })).rejects.toThrow();
  expect(h.db).not.toHaveBeenCalled();
  db({ wc91_read: [msg("a", "bo", undefined, { photo: PHOTO })] });
  expect((await readServer({ data: { channel: CH } }))[0]!.photo).toBe(`https://x.test/${PHOTO}`);
});

it("shows your servers first, and lets staff answer people who asked", async () => {
  const card = (name: string, joined: boolean) => ({ id: name, slug: name, name, about: "", color: "#ffd400", joined, members: 1, today: 0, fresh: joined });
  h.rpc.mockResolvedValue({ data: { staff: true, servers: [card("Skate", true), card("Movies", false)], asked: [{ id: "q", name: "Chess", about: "", color: "#ffd400", mine: false, by: "bo" }] }, error: null });
  show(<ServersPage userId={ME} />);
  expect(await screen.findByText("Yours")).toBeTruthy();
  expect(screen.getByText("New")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open Chess" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc91_decide", { p_server: "q", p_yes: true }));
});
it("lets people read before joining, and write after", async () => {
  db({ wc91_read: [msg("hello", "bo")] });
  h.rpc.mockResolvedValue({ data: server({ joined: false, rank: 0 }), error: null });
  show(<ServerRoom slug="skate" userId={ME} />);
  expect(await screen.findByText("hello")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc91_join", { p_server: ID, p_on: true }));
  cleanup();
  db({ wc91_read: [], wc91_say: "new" });
  h.rpc.mockResolvedValue({ data: server(), error: null });
  show(<ServerRoom slug="skate" userId={ME} />);
  fireEvent.change(await screen.findByLabelText("Message #talk"), { target: { value: "yo" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(h.db).toHaveBeenCalledWith("wc91_say", expect.objectContaining({ p_body: "yo" })));
});
it("only offers what you're allowed to do, and asks twice before a ban", () => {
  const act = vi.fn();
  const head: ServerMember = { ...who("cy"), role: "head", rank: 3, muted: false };
  show(<MemberRow p={head} server={server({ rank: 2 })} userId={ME} onAct={act} busy={false} />);
  expect(screen.queryByRole("button")).toBeNull();
  cleanup();
  show(<MemberRow p={head} server={server({ rank: 5 })} userId={ME} onAct={act} busy={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Manage @cy" }));
  fireEvent.click(screen.getByText("Ban"));
  expect(act).not.toHaveBeenCalled();
  expect(screen.getByText(/You'll run this server instead of them/)).toBeTruthy();
  fireEvent.click(screen.getByText("Ban"));
  expect(act).toHaveBeenCalledWith("cy", "ban");
});
