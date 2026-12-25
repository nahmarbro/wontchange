import { afterEach, expect, it, vi } from "vitest";
import { alertsOn, turnAlertsOff, turnAlertsOn } from "@/lib/alerts";
import { inPhoneApp } from "@/lib/native";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
const token = "ab".repeat(32);
const phone = (answer: unknown) => { const postMessage = vi.fn(async () => answer); (window as any).webkit = { messageHandlers: { wontchange: { postMessage } } }; return postMessage; };
afterEach(() => { delete (window as any).webkit; rpc.mockReset(); });

it("knows when it isn't in the iPhone app", () => { expect(inPhoneApp()).toBe(false); phone(null); expect(inPhoneApp()).toBe(true); });

it("signs the phone up only after the person says yes", async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  phone({ permission: "denied", token: null });
  expect(await turnAlertsOn()).toBe("denied");
  expect(rpc).not.toHaveBeenCalled();
  phone({ permission: "granted", token });
  expect(await turnAlertsOn()).toBe("granted");
  expect(rpc).toHaveBeenCalledWith("wc101_phone_on", { p_token: token });
});

it("says so when Apple gives no address, and turns off the right phone", async () => {
  phone({ permission: "granted", token: null });
  await expect(turnAlertsOn()).rejects.toThrow("Apple");
  expect(await alertsOn()).toBe(false);
  rpc.mockResolvedValue({ data: true, error: null });
  phone({ permission: "granted", token });
  expect(await alertsOn()).toBe(true);
  await turnAlertsOff();
  expect(rpc).toHaveBeenLastCalledWith("wc101_phone_off", { p_token: token });
});
