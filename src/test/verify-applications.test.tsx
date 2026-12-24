import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
import { AnnouncementCard } from "@/components/AnnouncementCard";
import { VerifyApplications } from "@/components/VerifyApplications";
import { announcementButton, withLinks } from "@/lib/announcement";
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>, useRouterState: () => "/" }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("lets staff turn somebody down with a note, or verify them", async () => {
  const a = { id: "1", user_id: "u", username: "bo", standing: "artist", reason: "I make beats every week.", link: "javascript:alert(1)", at: "2026-12-24T00:00:00Z" };
  h.rpc.mockImplementation(async (fn: string) => ({ data: fn === "wc94_queue" ? [a] : null, error: null }));
  render(<QueryClientProvider client={new QueryClient()}><VerifyApplications /></QueryClientProvider>);
  expect(await screen.findByText("I make beats every week.")).toBeInTheDocument();
  expect(screen.queryByText("javascript:alert(1)")).toBeNull();
  fireEvent.change(screen.getByLabelText(/Note to @bo/), { target: { value: " Post more first " } });
  fireEvent.click(screen.getByText("Turn down"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc94_answer", { p_id: "1", p_yes: false, p_note: "Post more first" }));
  await waitFor(() => expect(screen.getByText("Verify")).toBeEnabled());
  fireEvent.click(screen.getByText("Verify"));
  await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("wc94_answer", { p_id: "1", p_yes: true, p_note: "" }));
});
it("makes web addresses in an announcement tappable, without the full stop after them", () => {
  expect(withLinks("Go to https://a.co/verify.html. Now")).toEqual([{ text: "Go to " }, { text: "https://a.co/verify.html", href: "https://a.co/verify.html" }, { text: ". Now" }]);
  render(<AnnouncementCard id="a" text="Apply at https://a.co/verify.html" onClose={() => {}} />);
  expect(screen.getByRole("link", { name: "https://a.co/verify.html" })).toHaveAttribute("target", "_blank");
});
it("turns an address on its own line into a button in a short announcement", () => {
  render(<AnnouncementCard id="a" text={"Get verified\n\nApplications are open.\n\nhttps://a.co/verify\n\n- mar"} onClose={() => {}} />);
  expect(screen.getByRole("link", { name: "Apply now" })).toHaveAttribute("href", "https://a.co/verify");
  expect(screen.queryByText(/https/)).toBeNull();
  expect(announcementButton("Join in: https://a.co")).toEqual({ rest: "", button: { label: "Join in", href: "https://a.co" } });
  expect(announcementButton("Nothing here.").button).toBeNull();
});
