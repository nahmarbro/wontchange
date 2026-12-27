import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("../lib/leaked-password", () => ({ hasLeaked: async () => false, LEAKED: "leaked" }));
import { ResetPasswordForm } from "@/components/wontchange-all-in-one";
import { appLinks } from "@/lib/app-links";

const auth = {
  verifyOtp: vi.fn(), updateUser: vi.fn(),
  getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => undefined } } })),
};
const done = vi.fn();
const save = async () => {
  fireEvent.change(await screen.findByLabelText("New password"), { target: { value: "new-pass-1" } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "new-pass-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
};
beforeEach(() => {
  vi.clearAllMocks();
  auth.verifyOtp.mockResolvedValue({ error: null });
  auth.updateUser.mockResolvedValue({ error: null });
  window.history.replaceState(null, "", "/reset-password?token_hash=abc&type=recovery");
});

it("doesn't spend the link by opening it, then changes the password and signs in", async () => {
  render(<ResetPasswordForm client={{ auth }} onDone={done} />);
  await screen.findByLabelText("New password");
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  await save();
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "abc", type: "recovery" });
  expect(auth.updateUser).toHaveBeenCalledWith({ password: "new-pass-1" });
});
it("never changes a password with a used link", async () => {
  auth.verifyOtp.mockResolvedValue({ error: { name: "AuthApiError", status: 403, message: "expired" } });
  render(<ResetPasswordForm client={{ auth }} onDone={done} />);
  await save();
  expect(await screen.findByText(/invalid or expired/)).toBeTruthy();
  expect(auth.updateUser).not.toHaveBeenCalled();
  expect(done).not.toHaveBeenCalled();
});
it("lets them try another password without needing a new link", async () => {
  auth.updateUser.mockResolvedValueOnce({ error: new Error("Password is too weak") });
  render(<ResetPasswordForm client={{ auth }} onDone={done} />);
  await save();
  await screen.findByRole("alert");
  await save();
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(auth.verifyOtp).toHaveBeenCalledOnce();
});
it("tells Apple that only the reset link opens the app", async () => {
  const reply = appLinks();
  expect(reply.headers.get("content-type")).toContain("application/json");
  expect((await reply.json()).applinks.details[0].components).toEqual([{ "/": "/reset-password" }]);
});
