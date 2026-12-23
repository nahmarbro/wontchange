import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), moderate: vi.fn(), remove: vi.fn(), sign: vi.fn(), review: vi.fn(), access: vi.fn() }));
const me = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222", some = "33333333-3333-4333-8333-333333333333";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "11111111-1111-4111-8111-111111111111" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc, storage: { from: () => ({ remove: h.remove, createSignedUrls: h.sign }) } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: p } }) }) } } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
vi.mock("@/lib/chat-background-review.server", () => ({ readBackgroundForReview: h.review }));
vi.mock("@/lib/chat-access.server", () => ({ accessFor: h.access }));
vi.mock("@/lib/minds.functions", () => ({ getProfileMinds: vi.fn(), savePin: vi.fn() }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { GuestbookSection, Together } from "@/components/Together";
import { doTogether, readTogether, saveTogether } from "@/lib/together.functions";

const ok = { allowed: true, needsReview: false, categories: [], severity: "none", reason: "" }, path = `${me}/${some}.jpg`;
let data: Record<string, unknown>;
beforeEach(() => {
  data = { wc72_path_used: false };
  h.rpc.mockReset().mockImplementation(async (fn: string) => ({ data: fn in data ? data[fn] : null, error: null }));
  h.moderate.mockReset().mockResolvedValue(ok); h.remove.mockReset().mockResolvedValue({}); h.review.mockReset().mockResolvedValue([{ kind: "image", url: "data:" }]); h.access.mockReset();
  h.sign.mockReset().mockImplementation(async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}`, error: null })) }));
});
const show = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
const called = (fn: string) => h.rpc.mock.calls.some((c) => c[0] === fn);

it("checks words and pictures before saving, and throws rejected pictures away", async () => {
  h.moderate.mockResolvedValueOnce({ ...ok, allowed: false, severity: "high", categories: ["harassment"] });
  await expect(saveTogether({ data: { kind: "letter", to: other, body: "mean" } })).rejects.toThrow();
  expect(called("wc72_letter_add")).toBe(false);
  h.moderate.mockResolvedValueOnce({ ...ok, needsReview: true });
  await expect(saveTogether({ data: { kind: "blind", body: "hi", photo: path } })).rejects.toThrow("safety-check");
  expect(called("wc72_blind_add")).toBe(false);
  expect(h.remove).toHaveBeenCalledWith([path]);
  await saveTogether({ data: { kind: "blind", body: "hi", photo: path } });
  expect(h.moderate).toHaveBeenLastCalledWith("hi", expect.anything(), { requireMediaReview: true, workersImageReview: true });
  expect(called("wc72_blind_add")).toBe(true);
});

it("won't use somebody else's picture, or delete one that's already in use", async () => {
  await expect(saveTogether({ data: { kind: "link", chain: some, caption: "", photo: `${other}/${some}.jpg` } })).rejects.toThrow("does not belong");
  data.wc72_path_used = true;
  await expect(saveTogether({ data: { kind: "link", chain: some, caption: "", photo: path } })).rejects.toThrow("Upload the picture again");
  expect(h.remove).not.toHaveBeenCalled();
});

it("swaps stored paths for links and never sends the path itself", async () => {
  data.wc72_chain_list = [{ id: some, links: [{ id: "l", photo: path }] }];
  expect(JSON.parse((await readTogether({ data: { what: "chains" } })).json)[0].links[0].photo).toBe(`https://signed/${path}`);
  await expect(readTogether({ data: { what: "guestbook" } })).rejects.toThrow();
});

it("lets only the group's creator and moderators wipe the doodle board", async () => {
  h.access.mockResolvedValueOnce({ role: "member" });
  await expect(doTogether({ data: { act: "clear", id: some, base: 1 } })).rejects.toThrow("Only the group's creator");
  expect(called("wc72_doodle_save")).toBe(false);
  h.access.mockResolvedValueOnce({ role: "owner" }); data.wc72_doodle_save = path;
  await doTogether({ data: { act: "clear", id: some, base: 1 } });
  expect(h.remove).toHaveBeenCalledWith([path]);
});

const nova = { id: other, username: "nova", avatar_url: null };
it("keeps a blind author hidden until you vote", async () => {
  data.wc72_blind_list = [{ id: some, body: "crocs are fine", photo: null, at: "", mine: false, vote: null, by: null, yes: null, no: null, can_remove: false }];
  show(<Together userId={me} tab="blind" />);
  expect(await screen.findByText("Who said this?")).toBeInTheDocument();
  expect(screen.queryByText(/agree$/)).toBeNull();
  fireEvent.click(screen.getByText("AGREE"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc72_blind_vote", { p_user: me, p_id: some, p_up: true }));
});

it("shows a travelling letter without its words, and a sealed capsule with only its date", async () => {
  data.wc72_letter_list = { inbox: [{ id: some, by: nova, here: false, read: false, at: "2026-12-01", body: null }], sent: [], friends: [nova] };
  show(<Together userId={me} tab="mail" />);
  expect(await screen.findByText(/On its way/)).toBeInTheDocument();
  expect(screen.queryByText("OPEN LETTER")).toBeNull();
  cleanup();
  data.wc72_capsule_list = [{ id: some, by: nova, mine: false, opens_at: "2099-01-02T12:00:00Z", at: "", open: false, body: null, photo: null, can_remove: false }];
  show(<Together userId={me} tab="capsules" />);
  expect(await screen.findByText(/Opens Jan 2, 2099/)).toBeInTheDocument();
  expect(screen.queryByText("Report")).toBeNull();
});

it("keeps the card up after a vote to show who it was, then moves on", async () => {
  const blind = { photo: null, at: "", mine: false, vote: null, by: null, yes: null, no: null, can_remove: false };
  data.wc72_blind_list = [{ ...blind, id: some, body: "crocs are fine" }, { ...blind, id: other, body: "soup is a drink" }];
  show(<Together userId={me} tab="blind" />);
  await screen.findByText("crocs are fine");
  expect(screen.queryByText("soup is a drink")).toBeNull();
  data.wc72_blind_list = [{ ...blind, id: some, body: "crocs are fine", vote: true, by: nova, yes: 3, no: 1 }, { ...blind, id: other, body: "soup is a drink" }];
  fireEvent.click(screen.getByText("AGREE"));
  expect(await screen.findByText("75% agree")).toBeInTheDocument();
  expect(screen.getByText("@nova")).toBeInTheDocument();
  fireEvent.click(screen.getByText("NEXT ONE (1 LEFT)"));
  expect(screen.getByText("soup is a drink")).toBeInTheDocument();
  expect(screen.getByText("Names revealed")).toBeInTheDocument();
});

it("marks a letter as read only once its envelope is opened", async () => {
  data.wc72_letter_list = { inbox: [{ id: some, by: nova, here: true, read: false, at: "2026-12-01T12:00:00Z", body: "miss you" }], sent: [], friends: [nova] };
  show(<Together userId={me} tab="mail" />);
  const envelope = await screen.findByText("OPEN LETTER");
  expect(screen.queryByText("miss you")).toBeNull();
  expect(called("wc72_letter_read")).toBe(false);
  fireEvent.click(envelope);
  expect(await screen.findByText("miss you")).toBeInTheDocument();
  await waitFor(() => expect(called("wc72_letter_read")).toBe(true));
});

it("shows a chain's newest photo and only offers a turn to people who may add", async () => {
  const link = (n: string, caption: string) => ({ id: n, by: nova, photo: path, caption, can_remove: false });
  data.wc72_chain_list = [{ id: some, topic: "Shoes today", by: nova, can_add: false, links: [link("a", "first"), link("b", "second")] }];
  show(<Together userId={me} tab="chains" />);
  expect(await screen.findByText("2 of 2")).toBeInTheDocument();
  expect(screen.getByText("second")).toBeInTheDocument();
  expect(screen.queryByText("Your turn")).toBeNull();
  fireEvent.click(screen.getByLabelText("Photo 1 by nova"));
  expect(screen.getByText("first")).toBeInTheDocument();
});

it("leaves the profile alone if the guestbook can't load, and asks before deleting", async () => {
  h.rpc.mockResolvedValueOnce({ data: null, error: { code: "42883", message: "missing" } });
  const bad = show(<GuestbookSection ownerId={other} userId={me} />);
  await waitFor(() => expect(h.rpc).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(bad.container).toBeEmptyDOMElement();
  cleanup();
  data.wc72_guestbook_list = { can_sign: true, entries: [{ id: some, body: "was here", at: "2026-12-01", by: nova, can_remove: true }] };
  show(<GuestbookSection ownerId={me} userId={me} />);
  fireEvent.click(await screen.findByText("Delete"));
  expect(called("wc72_remove")).toBe(false);
  fireEvent.click(screen.getByText("Delete"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc72_remove", { p_user: me, p_kind: "guestbook", p_id: some }));
});
