import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
import { readableOn, StaffTag, StaffTagColorPicker, STAFF_ROLE_INFO } from "@/components/StaffRoleBadge";

const show = (node: React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};
let rows: Record<string, unknown>[];
beforeEach(() => {
  rows = [
    { user_id: "o", role: "owner", color: null },
    { user_id: "c", role: "co-owner", color: "#ff00aa" },
    { user_id: "m", role: "moderator", color: "javascript:alert(1)" },
    { user_id: "x", role: "something-else", color: null },
  ];
  mocks.rpc.mockReset().mockImplementation(async (name: string) => (name === "wc65_staff_roles" ? { data: rows, error: null } : { data: null, error: null }));
});

it("shows a plain tag saying what they are, in the default colour until they pick one", async () => {
  show(<StaffTag userId="o" />);
  const tag = await screen.findByText("OWNER");
  expect(tag).toHaveStyle({ backgroundColor: STAFF_ROLE_INFO.owner.color });
});

it("uses the colour a staff member chose, and ignores a colour that is not a plain hex value", async () => {
  const a = show(<StaffTag userId="c" />);
  expect(await screen.findByText("CO-OWNER")).toHaveStyle({ backgroundColor: "#ff00aa" });
  a.unmount();
  show(<StaffTag userId="m" />);
  expect(await screen.findByText("MODERATOR")).toHaveStyle({ backgroundColor: STAFF_ROLE_INFO.moderator.color });
});

it("keeps the words readable on light and dark colours", () => {
  expect(readableOn("#ffffff")).toBe("#111111");
  expect(readableOn("#ffe600")).toBe("#111111");
  expect(readableOn("#000000")).toBe("#ffffff");
  expect(readableOn("#7c3aed")).toBe("#ffffff");
});

it("shows no tag for ordinary members, unknown roles, or when staff cannot be loaded", async () => {
  const view = show(<><StaffTag userId="nobody" /><StaffTag userId="x" /></>);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(view.container.textContent).toBe("");
  view.unmount();
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "db secret" } });
  const failed = show(<StaffTag userId="o" />);
  await new Promise((r) => setTimeout(r, 30));
  expect(failed.container.textContent).toBe("");
});

it("lets staff pick any colour, save it through the checked function, and go back to the default", async () => {
  show(<StaffTagColorPicker userId="c" />);
  const picker = (await screen.findByLabelText("Tag colour")) as HTMLInputElement;
  const save = screen.getByRole("button", { name: "Save colour" });
  expect(save).toBeDisabled();
  fireEvent.change(picker, { target: { value: "#00ccff" } });
  fireEvent.click(save);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_set_staff_tag_color", { p_color: "#00ccff" }));
  fireEvent.click(await screen.findByRole("button", { name: "Use default" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_set_staff_tag_color", { p_color: null }));
});

it("shows the refusal and offers nothing to people who are not staff", async () => {
  mocks.rpc.mockImplementation(async (name: string) => (name === "wc65_staff_roles" ? { data: rows, error: null } : { data: null, error: { message: "Only staff have a tag" } }));
  const other = show(<StaffTagColorPicker userId="nobody" />);
  await new Promise((r) => setTimeout(r, 20));
  expect(other.container.textContent).toBe("");
  other.unmount();
  show(<StaffTagColorPicker userId="o" />);
  fireEvent.change(await screen.findByLabelText("Tag colour"), { target: { value: "#123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Save colour" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Only staff have a tag");
});
