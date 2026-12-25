import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AgeCheck } from "@/components/AgeCheck";
import { ageOn } from "@/lib/adults";

const h = vi.hoisted(() => ({ rpc: vi.fn(), path: "/" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc, auth: { signOut: vi.fn() } } }));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: { id: "me" }, ready: true }) }));
vi.mock("@tanstack/react-router", () => ({ useRouterState: () => h.path }));
vi.mock("@/components/IdCheck", () => ({ IdCheck: () => null }));
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })}><AgeCheck /></QueryClientProvider>);
const answers = (state: unknown, next: unknown = "ok") => h.rpc.mockImplementation(async (name: string) => ({ data: name === "wc100_state" ? state : next, error: null }));
afterEach(() => { cleanup(); h.rpc.mockReset(); h.path = "/"; });

it("counts whole years and turns down dates that aren't real", () => {
  const today = new Date(2026, 11, 25);
  expect(ageOn("2008-12-25", today)).toBe(18);
  expect(ageOn("2008-12-26", today)).toBe(17);
  expect(ageOn("2008-02-31", today)).toBeNull();
  expect(ageOn("2030-01-01", today)).toBeNull();
  expect(ageOn("", today)).toBeNull();
});

it("lets an adult in after one answer", async () => {
  answers("ask"); show();
  fireEvent.change(await screen.findByLabelText("Birth date"), { target: { value: "1990-05-05" } });
  fireEvent.click(screen.getByText("CONTINUE"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(h.rpc).toHaveBeenCalledWith("wc100_answer", { p_born: "1990-05-05" });
});

it("double-checks a date under 18 before pausing the account", async () => {
  answers("ask", "under"); show();
  fireEvent.change(await screen.findByLabelText("Birth date"), { target: { value: `${new Date().getFullYear() - 10}-01-01` } });
  fireEvent.click(screen.getByText("CONTINUE"));
  expect(h.rpc).not.toHaveBeenCalledWith("wc100_answer", expect.anything());
  fireEvent.click(screen.getByText("THE DATE IS RIGHT"));
  expect(await screen.findByText("COME BACK AT 18.")).toBeTruthy();
});

it("stays out of the way when it can't ask, and on the privacy page", async () => {
  h.rpc.mockResolvedValue({ data: null, error: { message: "no such function" } }); show();
  await waitFor(() => expect(h.rpc).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("dialog")).toBeNull();
  cleanup(); h.path = "/privacy"; answers("ask"); show();
  await waitFor(() => expect(h.rpc).toHaveBeenCalledTimes(3));
  expect(screen.queryByRole("dialog")).toBeNull();
});
