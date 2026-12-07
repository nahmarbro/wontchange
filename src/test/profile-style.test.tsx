import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ProfileStatus, ProfileStyleEditor } from "@/components/ProfileStyle";

const mocks = vi.hoisted(() => ({ save: vi.fn(), row: null as unknown, readError: false }));
vi.mock("@/lib/profile-style.functions", () => ({ saveProfileStyle: mocks.save }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq"]) b[k] = () => b;
      b.maybeSingle = () => Promise.resolve(mocks.readError ? { data: null, error: { message: "x" } } : { data: mocks.row, error: null });
      return b;
    },
  },
}));

const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => {
  mocks.save.mockReset().mockResolvedValue({ ok: true });
  mocks.readError = false;
  mocks.row = { mood: "in my bag", playing: "Nights – Frank Ocean", accent: "#a855f7", layout: "list" };
});

it("shows mood and now playing under the name", async () => {
  wrap(<ProfileStatus userId="u1" />);
  const status = await screen.findByLabelText("Status");
  expect(status).toHaveTextContent("in my bag");
  expect(status).toHaveTextContent("Nights – Frank Ocean");
});

it("shows nothing when there is no status, no row, or a read problem", async () => {
  mocks.row = { mood: null, playing: null, accent: null, layout: "grid" };
  const first = wrap(<ProfileStatus userId="u1" />);
  await waitFor(() => expect(screen.queryByLabelText("Status")).toBeNull());
  first.unmount();
  mocks.row = null;
  const second = wrap(<ProfileStatus userId="u2" />);
  await waitFor(() => expect(screen.queryByLabelText("Status")).toBeNull());
  second.unmount();
  mocks.readError = true;
  wrap(<ProfileStatus userId="u3" />);
  await waitFor(() => expect(screen.queryByLabelText("Status")).toBeNull());
});

it("edits through the safety-checked server function with the current values pre-filled", async () => {
  wrap(<ProfileStyleEditor userId="u1" />);
  await waitFor(() => expect(mocks.row).toBeTruthy());
  await new Promise((r) => setTimeout(r, 20));
  fireEvent.click(screen.getByRole("button", { name: /Edit status/ }));
  expect(screen.getByLabelText("Mood")).toHaveValue("in my bag");
  fireEvent.change(screen.getByLabelText("Mood"), { target: { value: "locked in" } });
  fireEvent.change(screen.getByLabelText("Now playing"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Accent #e11d48" }));
  fireEvent.click(screen.getByRole("button", { name: "Grid" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: { mood: "locked in", playing: null, accent: "#e11d48", layout: "grid" } }));
});

it("shows the safety refusal and keeps the editor open", async () => {
  mocks.save.mockRejectedValue(new Error("That wording isn't allowed here."));
  wrap(<ProfileStyleEditor userId="u1" />);
  fireEvent.click(screen.getByRole("button", { name: /Edit status/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("isn't allowed");
  expect(screen.getByLabelText("Mood")).toBeInTheDocument();
});
