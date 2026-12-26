import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
type Me = { id: string; user_metadata: Record<string, unknown> };
const h = vi.hoisted(() => ({ user: null as null | { id: string; user_metadata: Record<string, unknown> }, rows: [] as { blocker_id: string; blocked_id: string }[], update: vi.fn(), signOut: vi.fn(), path: "/" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ or: async () => ({ data: h.rows, error: null }) }) }), auth: { updateUser: h.update, signOut: h.signOut } } }));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: h.user, ready: true }) }));
vi.mock("@tanstack/react-router", () => ({ useRouterState: () => h.path }));
vi.mock("@/components/DeleteAccount", () => ({ DeleteAccount: () => <p>delete it here</p> }));
import { AiConsent } from "@/components/AiConsent";
import { ReportForm } from "@/components/ReportForm";
import { blocksChanged, BlockWatch, useUnblocked } from "@/lib/blocks";

const show = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const me = (user_metadata = {}): Me => ({ id: "me", user_metadata });
beforeEach(() => { h.user = me(); h.rows = []; h.path = "/"; h.update.mockReset().mockResolvedValue({ error: null }); });
afterEach(cleanup);

it("hides people on both sides of a block, and again as soon as it changes", async () => {
  const List = () => <ul>{useUnblocked().keep(["me", "one", "two", "three"], (x) => x).map((x) => <li key={x}>{x}</li>)}</ul>;
  h.rows = [{ blocker_id: "me", blocked_id: "one" }, { blocker_id: "two", blocked_id: "me" }];
  show(<><BlockWatch /><List /></>);
  await waitFor(() => expect(screen.getAllByRole("listitem").map((x) => x.textContent)).toEqual(["me", "three"]));
  h.rows = []; blocksChanged();
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(4));
});
it("asks about AI once, naming who gets it", async () => {
  show(<AiConsent />);
  const box = screen.getByRole("dialog");
  expect(box.textContent).toContain("Google");
  expect(box.textContent).toContain("Cloudflare");
  fireEvent.click(screen.getByRole("button", { name: "YES, THAT'S OKAY" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(h.update).toHaveBeenCalledWith({ data: { ai_ok: expect.any(String) } });
});
it("lets somebody say no, and keeps asking if yes didn't save", async () => {
  h.update.mockResolvedValue({ error: { message: "offline" } });
  show(<AiConsent />);
  fireEvent.click(screen.getByRole("button", { name: "YES, THAT'S OKAY" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "NO" }));
  expect(screen.getByText("delete it here")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "SIGN OUT" }));
  expect(h.signOut).toHaveBeenCalled();
});
it("doesn't ask people who said yes, aren't signed in, or are reading the privacy page", () => {
  h.user = me({ ai_ok: "2026-12-25" }); show(<AiConsent />); expect(screen.queryByRole("dialog")).toBeNull(); cleanup();
  h.user = null; show(<AiConsent />); expect(screen.queryByRole("dialog")).toBeNull(); cleanup();
  h.user = me(); h.path = "/privacy"; show(<AiConsent />); expect(screen.queryByRole("dialog")).toBeNull();
});
it("sends a report from the page itself", () => {
  const onSend = vi.fn();
  render(<ReportForm busy={false} onSend={onSend} onCancel={() => undefined} />);
  expect(screen.getByRole("button", { name: "Send report" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("What's wrong?"), { target: { value: "Bullying or harassment" } });
  fireEvent.change(screen.getByLabelText("Anything else?"), { target: { value: "keeps messaging me" } });
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));
  expect(onSend).toHaveBeenCalledWith("Bullying or harassment: keeps messaging me");
});
it("never uses a question box the iPhone app can't show", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (f.name === "test" ? [] : files(join(dir, f.name))) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
  expect(files("src").filter((f) => /(^|[^\w.])(window\.)?prompt\(["'`]/.test(readFileSync(f, "utf8")))).toEqual([]);
});
