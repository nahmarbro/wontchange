import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ erase: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signOut: vi.fn(async () => ({})) } } }));
vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: () => h.erase };
  return { createServerFn: () => chain };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { DeleteAccount } from "@/components/DeleteAccount";
import { eraseAccount } from "@/lib/delete-account.functions";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** A stand-in for the server's database that remembers what happened, in order. */
function stand({ owner = false, refuses = false, stuck = "" } = {}) {
  const did: string[] = [], removed: Record<string, string[]> = {};
  const db = {
    rpc: async () => ({ data: owner, error: null }),
    from: (table: string) => table === "wc3_messages"
      ? { select: () => ({ eq: () => ({ not: () => ({ order: () => ({ range: async () => ({ data: [{ voice_path: "chat/me/hi.webm" }], error: null }) }) }) }) }) }
      : { insert: async (row: { state: string }) => { did.push(`log ${row.state}`); return { error: null }; } },
    auth: { admin: { deleteUser: async (id: string) => { did.push(`delete ${id}`); return { error: refuses ? { message: "no" } : null }; } } },
    storage: { from: (bucket: string) => ({
      list: async (folder: string) => bucket === stuck ? { data: null, error: new Error("down") } : { data: bucket === "media" && folder === "me" ? [{ id: "1", name: "a.jpg" }, { id: null, name: "badges" }] : bucket === "media" ? [{ id: "2", name: "logo.png" }] : [], error: null },
      remove: async (paths: string[]) => { did.push("files"); (removed[bucket] ??= []).push(...paths); return { error: null }; },
    }) },
  };
  return { db: db as never, did, removed };
}

it("deletes the account first, then every file, then writes it down", async () => {
  const { db, did, removed } = stand();
  expect(await eraseAccount(db, "me")).toEqual({ ok: true });
  expect(did[0]).toBe("delete me");
  expect(did.at(-1)).toBe("log complete");
  expect(removed).toEqual({ "wc3-voice": ["chat/me/hi.webm"], media: ["me/a.jpg", "me/badges/logo.png"] });
});
it("touches no files when the account couldn't be deleted, and never deletes the owner", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const refused = stand({ refuses: true });
  expect(await eraseAccount(refused.db, "me")).toMatchObject({ ok: false });
  expect(refused.did).toEqual(["delete me"]);
  const owner = stand({ owner: true });
  expect(await eraseAccount(owner.db, "me")).toMatchObject({ ok: false });
  expect(owner.did).toEqual([]);
});
it("notes when some files were left behind", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { db, did } = stand({ stuck: "avatars" });
  expect(await eraseAccount(db, "me")).toEqual({ ok: true });
  expect(did.at(-1)).toBe("log failed");
});
it("needs DELETE typed, and says so when it doesn't work", async () => {
  h.erase.mockResolvedValue({ ok: false, message: "Your account couldn't be deleted." });
  render(<QueryClientProvider client={new QueryClient()}><DeleteAccount /></QueryClientProvider>);
  const button = screen.getByRole("button", { name: "DELETE MY ACCOUNT" });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("couldn't be deleted");
  expect(h.erase).toHaveBeenCalledWith({ data: { confirm: "DELETE" } });
});
