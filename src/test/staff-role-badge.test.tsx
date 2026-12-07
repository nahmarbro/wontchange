import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
import { StaffRoleBadge, StaffRoleLabel, STAFF_ROLE_INFO } from "@/components/StaffRoleBadge";

const show = (node: React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
};
beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({
    data: [
      { user_id: "o", role: "owner" },
      { user_id: "c", role: "co-owner" },
      { user_id: "m", role: "moderator" },
      { user_id: "x", role: "something-else" },
    ],
    error: null,
  });
});

it("labels the owner, the co-owner and a moderator with their own coloured shield", async () => {
  for (const [id, label] of [["o", "Owner"], ["c", "Co-owner"], ["m", "Moderator"]] as const) {
    const view = show(<StaffRoleLabel userId={id} />);
    expect(await screen.findByText(label.toUpperCase())).toBeInTheDocument();
    expect(screen.getByRole("img", { name: label })).toBeInTheDocument();
    view.unmount();
  }
  expect(new Set(Object.values(STAFF_ROLE_INFO).map((r) => r.color)).size).toBe(3);
  expect(mocks.rpc).toHaveBeenCalledWith("wc65_staff_roles");
});

it("shows only the small icon beside a name, with the role as its tooltip", async () => {
  show(<StaffRoleBadge userId="m" />);
  const icon = await screen.findByRole("img", { name: "Moderator" });
  expect(icon.parentElement).toHaveAttribute("title", "Moderator");
});

it("shows nothing for ordinary members or unknown roles", async () => {
  const view = show(<><StaffRoleBadge userId="nobody" /><StaffRoleBadge userId="x" /><StaffRoleLabel userId="nobody" /></>);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 20));
  expect(view.container.querySelector("svg")).toBeNull();
});

it("shows nothing, and no error, if the badges cannot be loaded", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "db secret" } });
  const view = show(<><StaffRoleBadge userId="o" /><StaffRoleLabel userId="o" /></>);
  await new Promise((r) => setTimeout(r, 30));
  expect(view.container.querySelector("svg")).toBeNull();
  expect(screen.queryByText(/secret/)).toBeNull();
});
