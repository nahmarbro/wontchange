import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cachedRole } from "@/lib/role-cache";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const client = (results: { data: unknown; error: unknown }[]) => {
  let listener: (() => void) | undefined;
  const rpc = vi.fn(async () => results.shift() ?? { data: null, error: null });
  return { c: { rpc, auth: { onAuthStateChange: (cb: () => void) => { listener = cb; } } }, rpc, signInOut: () => listener?.() };
};

it("asks once however many cards ask at the same time", async () => {
  const { c, rpc } = client([{ data: "owner", error: null }]);
  const answers = await Promise.all(Array.from({ length: 60 }, () => cachedRole(c, "wc3_my_role")));
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(new Set(answers)).toEqual(new Set(["owner"]));
});

it("keeps the two role functions separate", async () => {
  const { c, rpc } = client([{ data: "owner", error: null }, { data: "moderator", error: null }]);
  expect(await cachedRole(c, "wc3_my_role")).toBe("owner");
  expect(await cachedRole(c, "wc3_role")).toBe("moderator");
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("asks again after 5 minutes", async () => {
  const { c, rpc } = client([{ data: "owner", error: null }, { data: "moderator", error: null }]);
  await cachedRole(c, "wc3_my_role");
  vi.advanceTimersByTime(4 * 60_000);
  expect(await cachedRole(c, "wc3_my_role")).toBe("owner");
  vi.advanceTimersByTime(2 * 60_000);
  expect(await cachedRole(c, "wc3_my_role")).toBe("moderator");
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("forgets the answer when someone signs in or out", async () => {
  const { c, rpc, signInOut } = client([{ data: "owner", error: null }, { data: null, error: null }]);
  expect(await cachedRole(c, "wc3_my_role")).toBe("owner");
  signInOut();
  expect(await cachedRole(c, "wc3_my_role")).toBeNull();
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("never remembers a failed lookup, and treats it as no role", async () => {
  const { c, rpc } = client([{ data: null, error: { message: "permission denied" } }, { data: "moderator", error: null }]);
  expect(await cachedRole(c, "wc3_my_role")).toBeNull();
  expect(await cachedRole(c, "wc3_my_role")).toBe("moderator");
  expect(rpc).toHaveBeenCalledTimes(2);
  const boom = { rpc: vi.fn(() => Promise.reject(new Error("offline"))) };
  expect(await cachedRole(boom, "wc3_role")).toBeNull();
  expect(await cachedRole(boom, "wc3_role")).toBeNull();
  expect(boom.rpc).toHaveBeenCalledTimes(2);
});
