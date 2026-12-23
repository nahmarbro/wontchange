import { beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(), moderate: vi.fn(), upload: vi.fn(), remove: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (v: unknown) => v;
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (fn: typeof validate) => { validate = fn; return b; };
    b.handler = (fn: (o: unknown) => unknown) => async (o: { data?: unknown } = {}) => fn({ data: validate(o.data), context: { userId: "11111111-1111-4111-8111-111111111111" } });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc, storage: { from: () => ({ upload: h.upload, remove: h.remove }) } } }));
vi.mock("@/lib/moderation.server", () => ({ moderate: h.moderate }));
import { addMySound } from "@/lib/custom-sounds.functions";
import { fromBase64, isOurWav, MAX_SECONDS, toBase64, toWav, WAV_RATE } from "@/lib/wav";

const ok = { allowed: true, needsReview: false, categories: [], severity: "none", reason: "" };
const wav = toBase64(toWav(new Float32Array(WAV_RATE).fill(0.1))), data = { name: "my laugh", wav };
beforeEach(() => { h.rpc.mockReset().mockResolvedValue({ data: null, error: null }); h.moderate.mockReset().mockResolvedValue(ok); h.upload.mockReset().mockResolvedValue({ error: null }); h.remove.mockReset().mockResolvedValue({}); });
const added = () => h.rpc.mock.calls.find((c) => c[0] === "wc75_sound_add")?.[1];

it("accepts only the plain clip the app makes", () => {
  expect(isOurWav(fromBase64(wav))).toBe(true);
  expect(isOurWav(toWav(new Float32Array(WAV_RATE * MAX_SECONDS)))).toBe(true);
  expect(isOurWav(toWav(new Float32Array(WAV_RATE * 6)))).toBe(false);
  expect(isOurWav(new Uint8Array(50_000))).toBe(false);
  const extra = new Uint8Array([...fromBase64(wav), 1, 2]);
  expect(isOurWav(extra)).toBe(false);
});

it("turns away anyone who isn't verified before doing anything else", async () => {
  h.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Your own sounds are for verified members" } });
  await expect(addMySound({ data })).rejects.toThrow("verified members");
  expect(h.moderate).not.toHaveBeenCalled(); expect(h.upload).not.toHaveBeenCalled();
});

it("blocks a bad sound, and holds one it couldn't hear for a moderator", async () => {
  h.moderate.mockResolvedValueOnce(ok).mockResolvedValueOnce({ ...ok, allowed: false, severity: "high", categories: ["hate"] });
  await expect(addMySound({ data })).rejects.toThrow();
  expect(h.upload).not.toHaveBeenCalled();
  h.moderate.mockResolvedValueOnce(ok).mockResolvedValueOnce({ ...ok, allowed: false, needsReview: true });
  expect(await addMySound({ data })).toEqual({ waiting: true });
  expect(added()).toMatchObject({ p_ok: false, p_name: "my laugh" });
  h.rpc.mockClear();
  expect(await addMySound({ data })).toEqual({ waiting: false });
  expect(added()).toMatchObject({ p_ok: true });
});

it("deletes the file if it couldn't be saved", async () => {
  h.rpc.mockImplementation(async (fn: string) => ({ data: null, error: fn === "wc75_sound_add" ? { code: "P0001", message: "You have 8 sounds" } : null }));
  await expect(addMySound({ data })).rejects.toThrow("8 sounds");
  expect(h.remove).toHaveBeenCalled();
});
