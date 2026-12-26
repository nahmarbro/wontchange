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
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc, storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.test/avatars/${p}` } }) }) } } }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.db, storage: { from: () => ({ remove: h.remove, createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://x.test/${path}` })) }) }) } } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/chat-background-review.server", () => ({ readBackgroundForReview: h.read }));
vi.mock("@/components/OwnerName", () => ({ OwnerName: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, params }: { children: React.ReactNode; params?: { slug?: string } }) => <a href={`/${params?.slug ?? ""}`}>{children}</a>, useNavigate: () => h.nav }));

import { MemberRow, ServerRoom } from "@/components/ServerRoom";
import { ServersPage } from "@/components/Servers";
import { bySoonest, byVotes, carriesOn, channelName, joinPages, pollShares, songIn, type Server, type ServerMember, type ServerMessage } from "@/lib/servers";
import { PollCard } from "@/components/ServerParts";
import { readServer, readServerCovers, readServerHome, saveServer, sayInServer, setServerCover } from "@/lib/servers.functions";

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
  fireEvent.click(await screen.findByRole("button", { name: "talk" }));
  expect(await screen.findByText("hello")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc91_join", { p_server: ID, p_on: true }));
  cleanup();
  db({ wc91_read: [], wc91_say: "new" });
  h.rpc.mockResolvedValue({ data: server(), error: null });
  show(<ServerRoom slug="skate" userId={ME} />);
  fireEvent.click(await screen.findByRole("button", { name: "talk" }));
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

it("sorts lists by votes and plans by date, and works out a poll", () => {
  expect(byVotes([msg("a"), msg("b", "bo", undefined, { hearts: 2 })]).map((m) => m.id)).toEqual(["b", "a"]);
  expect(bySoonest([msg("late", "bo", undefined, { when: "2027-01-02T00:00:00Z" }), msg("soon", "bo", undefined, { when: "2027-01-01T00:00:00Z" })]).map((m) => m.id)).toEqual(["soon", "late"]);
  const o = (votes: number, mine = false) => ({ id: `${votes}`, label: "x", votes, mine });
  expect(pollShares([o(3, true), o(1)])).toEqual({ total: 4, voted: true, shares: [75, 25] });
  expect(pollShares([o(0), o(0)])).toEqual({ total: 0, voted: false, shares: [0, 0] });
});
it("never puts up a cover that wasn't checked, and only asks when you run the server", async () => {
  const used = { wc72_path_used: false, wc91_photo_used: false };
  db(used);
  h.moderate.mockResolvedValueOnce({ ...fine, needsReview: true });
  await expect(setServerCover({ data: { server: ID, photo: PHOTO } })).rejects.toThrow("safety-check");
  expect(h.remove).toHaveBeenCalledWith([PHOTO]);
  expect(h.db).not.toHaveBeenCalledWith("wc104_cover", expect.anything());
  h.moderate.mockClear(); h.remove.mockClear();
  h.db.mockImplementation(async (name: string) => (name === "wc104_may_run" ? { data: null, error: { code: "P0001", message: "Only whoever runs this server can change it" } } : { data: name in used ? false : null, error: null }));
  await expect(setServerCover({ data: { server: ID, photo: PHOTO } })).rejects.toThrow("runs this server");
  expect(h.moderate).not.toHaveBeenCalled();
  const old = PHOTO.replace("2000", "3000"); h.remove.mockClear();
  db({ ...used, wc104_cover: old });
  await setServerCover({ data: { server: ID, photo: PHOTO } });
  expect(h.db).toHaveBeenLastCalledWith("wc104_cover", { p_user: ME, p_server: ID, p_path: PHOTO });
  expect(h.remove).toHaveBeenCalledWith([old]);
  expect(h.remove).toHaveBeenCalledTimes(1);
});
it("checks a poll's answers too, and signs the pictures on the front", async () => {
  db({ wc104_say: "new", wc104_covers: { [ID]: PHOTO }, wc104_home: { [CH]: [msg("a", "bo", undefined, { photo: PHOTO })] } });
  await sayInServer({ data: { channel: CH, body: "Best?", photo: null, reply: null, options: ["one", "two"] } });
  expect(h.moderate).toHaveBeenLastCalledWith("Best?\none\ntwo");
  expect(h.db).toHaveBeenLastCalledWith("wc104_say", expect.objectContaining({ p_options: ["one", "two"], p_when: null }));
  expect((await readServerHome({ data: { server: ID } }))[CH]![0]!.photo).toBe(`https://x.test/${PHOTO}`);
  expect(await readServerCovers()).toEqual({ [ID]: `https://x.test/${PHOTO}` });
});
it("hides how a poll is going until you vote", async () => {
  const poll = (mine: boolean) => msg("Best deck?", "bo", undefined, { options: [{ id: "a", label: "8.0", votes: 3, mine }, { id: "b", label: "8.25", votes: 1, mine: false }] });
  h.rpc.mockResolvedValue({ data: null, error: null });
  show(<PollCard m={poll(false)} color="#ffd400" canVote onChanged={() => {}} />);
  expect(screen.queryByText("75%")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "8.25" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc104_vote", { p_option: "b" }));
  cleanup();
  show(<PollCard m={poll(true)} color="#ffd400" canVote onChanged={() => {}} />);
  expect(screen.getByText("75%")).toBeTruthy();
});
it("lets a member add a part, but not news, and offers nothing when that's off", async () => {
  db({}); h.rpc.mockResolvedValue({ data: server({ can_add: true }), error: null });
  show(<ServerRoom slug="skate" userId={ME} />);
  fireEvent.click((await screen.findAllByRole("button", { name: "Add a part" }))[0]!);
  expect(screen.queryByRole("button", { name: /^News/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Playlist/ }));
  fireEvent.click(screen.getByRole("button", { name: "Add it" }));
  await waitFor(() => expect(h.db).toHaveBeenCalledWith("wc91_channel", { p_user: ME, p_server: ID, p_name: "playlist", p_kind: "songs" }));
  cleanup();
  h.rpc.mockResolvedValue({ data: server({ can_add: false }), error: null });
  show(<ServerRoom slug="skate" userId={ME} />);
  await screen.findByRole("button", { name: "talk" });
  expect(screen.queryByRole("button", { name: "Add a part" })).toBeNull();
});
it("shows profile pictures in the chat, on the front and in the members list", async () => {
  const face = (id: string) => ({ ...who(id), avatar_url: `${ME}/${id}.jpeg` }), link = (id: string) => `https://cdn.test/avatars/${ME}/${id}.jpeg`;
  const said = { ...msg("hello"), by: face("bo") };
  db({ wc91_read: [said], wc104_home: { [CH]: [said] } });
  h.rpc.mockResolvedValue({ data: server({ people: [{ ...face("cy"), role: "member", rank: 1, muted: false }] }), error: null });
  show(<ServerRoom slug="skate" userId={ME} />);
  expect((await screen.findByAltText("bo's profile picture")).getAttribute("src")).toBe(link("bo"));
  fireEvent.click(screen.getByRole("button", { name: "talk" }));
  await screen.findByRole("list", { name: "#talk" });
  expect((await screen.findByAltText("bo's profile picture")).getAttribute("src")).toBe(link("bo"));
  fireEvent.click(screen.getByRole("button", { name: /members/ }));
  const members = screen.getByRole("region", { name: "Members" });
  expect(members.querySelector("img")?.getAttribute("src")).toBe(link("cy"));
});
