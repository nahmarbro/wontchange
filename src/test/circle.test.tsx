import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BroughtBadges, CircleButton, CirclePage, InviteClaim } from "@/components/Circle";
import { circleFirst, keepInvite, keptInvite, sinceText, streakText } from "@/lib/circle";

const h = vi.hoisted(() => ({ rpc: vi.fn(), user: null as null | { id: string; user_metadata: Record<string, unknown> } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: h.user, ready: true }) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, params }: { children: React.ReactNode; params?: { username?: string } }) => <a href={`/u/${params?.username ?? ""}`}>{children}</a> }));

const person = (id: string) => ({ id, username: id, name: id.toUpperCase(), avatar_url: null });
const answer = (all: Record<string, unknown>) => h.rpc.mockImplementation(async (name: string) => ({ data: all[name] ?? null, error: null }));
const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); h.user = null; });
afterEach(() => { cleanup(); h.rpc.mockReset(); });

it("puts your Circle first and leaves everything else in order", () => {
  expect(circleFirst(["a", "b", "c", "d"], new Set(["c", "b"]), (x) => x)).toEqual(["b", "c", "a", "d"]);
  expect(circleFirst(["a", "b"], undefined, (x) => x)).toEqual(["a", "b"]);
  expect(sinceText("2026-12-24T12:00:00Z")).toBe("since December 2026");
  expect(streakText(1)).toBe("1 day in a row");
});

it("only keeps a code that looks like one", () => {
  keepInvite("abc123def0"); expect(keptInvite()).toBe("abc123def0");
  keepInvite("<script>"); expect(keptInvite()).toBeNull();
});

it("shows who's asking, your link, and your Circle with streaks", async () => {
  answer({ wc90_home: { code: "abc123def0", circle: [{ ...person("bo"), since: "2026-12-01T12:00:00Z", streak: 4 }], asks: [person("ann")], sent: [person("cy")], brought: [person("dee")], by: person("mar"), hidden: false } });
  show(<CirclePage userId="me" />);
  expect(await screen.findByText(/\/join\/abc123def0$/)).toBeTruthy();
  expect(screen.getByText("4 days in a row")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Say yes to @ann" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc90_answer", { p_user: "ann", p_yes: true }));
  fireEvent.click(screen.getByRole("button", { name: "Take @bo out of your Circle" }));
  expect(h.rpc).not.toHaveBeenCalledWith("wc90_leave", expect.anything());
  await waitFor(() => expect(screen.getByRole("button", { name: "Take out" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Take out" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc90_leave", { p_user: "bo" }));
});

it("offers Add to Circle only once you follow each other", async () => {
  answer({ wc90_with: { state: "none", since: null, streak: 0, by: person("mar"), brought: 2 } });
  show(<><CircleButton userId="me" other="bo" username="bo" /><BroughtBadges userId="me" other="bo" /></>);
  expect(await screen.findByText("Brought in by @mar")).toBeTruthy();
  expect(screen.getByText("Brought in 2 people")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  cleanup();
  answer({ wc90_with: { state: "can_ask", since: null, streak: 0, by: null, brought: 0 } });
  show(<CircleButton userId="me" other="bo" username="bo" />);
  fireEvent.click(await screen.findByRole("button", { name: "Add to Circle" }));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc90_ask", { p_user: "bo" }));
});

it("finishes an invite once for a new account, and never for one without a code", async () => {
  answer({ wc90_claim: person("mar") });
  h.user = { id: "new", user_metadata: { invite: "abc123def0" } };
  show(<InviteClaim />);
  await waitFor(() => expect(localStorage.getItem("wc-invite-done-new")).toBe("1"));
  expect(h.rpc).toHaveBeenCalledTimes(1);
  cleanup();
  show(<InviteClaim />);
  h.user = { id: "old", user_metadata: {} };
  show(<InviteClaim />);
  expect(h.rpc).toHaveBeenCalledTimes(1);
});

it("gives the Connector badge at three people, and counts up to it", async () => {
  answer({ wc90_with: { state: "none", since: null, streak: 0, by: null, brought: 3 } });
  show(<BroughtBadges userId="me" other="bo" />);
  expect(await screen.findByText("Connector")).toBeTruthy();
  cleanup();
  answer({ wc90_home: { code: "abc123def0", circle: [], asks: [], sent: [], brought: [person("dee")], by: null, hidden: false } });
  show(<><CirclePage userId="me" /><BroughtBadges userId="me" other="me" /></>);
  expect(await screen.findByText("Bring in 2 more and get the Connector badge.")).toBeTruthy();
  expect(screen.queryByText("Connector")).toBeNull();
});
