import { afterEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ may: true as boolean, rpc: vi.fn(), update: vi.fn(), insert: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "mod" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/posts.server", () => ({ assertStaff: vi.fn(async () => undefined), POST_SELECT: "", toFeedPosts: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => {
  const chain: Record<string, unknown> = { then: (done: (v: unknown) => unknown) => Promise.resolve({ data: [{ role: "admin" }], error: null }).then(done) };
  for (const k of ["select", "eq", "in", "delete"]) chain[k] = () => chain;
  chain.update = (v: unknown) => { h.update(v); return chain; };
  chain.insert = (v: unknown) => { h.insert(v); return chain; };
  return { supabaseAdmin: { from: () => chain, rpc: (name: string, args: unknown) => { h.rpc(name, args); return Promise.resolve({ data: h.may, error: null }); } } };
});
import { modAction, setRole } from "@/lib/posts.functions";

const ID = "10000000-0000-4000-8000-000000000001";
afterEach(() => { h.may = true; vi.clearAllMocks(); });

it("can't pause somebody at your level or above, and nothing is changed or logged", async () => {
  h.may = false;
  await expect(modAction({ data: { action: "suspend", id: ID } })).rejects.toThrow("below you");
  await expect(setRole({ data: { userId: ID, role: "none" } })).rejects.toThrow("below you");
  expect(h.update).not.toHaveBeenCalled();
  expect(h.rpc).not.toHaveBeenCalledWith("wc92_did", expect.anything());
});
it("does it and writes it down", async () => {
  await modAction({ data: { action: "suspend", id: ID } });
  expect(h.update).toHaveBeenCalledWith({ suspended: true });
  expect(h.rpc).toHaveBeenLastCalledWith("wc92_did", { p_actor: "mod", p_action: "suspend", p_id: ID });
  await setRole({ data: { userId: ID, role: "moderator" } });
  expect(h.rpc).toHaveBeenLastCalledWith("wc92_add", { p_actor: "mod", p_action: "role_moderator", p_about: ID, p_detail: "" });
});
