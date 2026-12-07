import { describe, expect, it, vi } from "vitest";
import { fetchPushPublicKey, pushSupport, urlBase64ToUint8Array } from "@/lib/push";

const nav = (over: object = {}) => ({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", platform: "Win32", maxTouchPoints: 0, serviceWorker: {}, ...over }) as never;

describe("push helpers", () => {
  it("decodes a URL-safe base64 key", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
  });

  it("is ready when the browser can do push", () => {
    expect(pushSupport({ win: { PushManager: class {}, Notification: class {} } as never, nav: nav() })).toBe("ready");
  });

  it("asks iPhone users to add the app to the Home Screen when push isn't available in the browser", () => {
    const iphone = nav({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", serviceWorker: undefined });
    delete (iphone as { serviceWorker?: unknown }).serviceWorker;
    expect(pushSupport({ win: { matchMedia: () => ({ matches: false }) } as never, nav: iphone })).toBe("needs-install");
  });

  it("says unsupported for old browsers and for iPhone apps that are already installed but still can't push", () => {
    expect(pushSupport({ win: {} as never, nav: nav({ serviceWorker: undefined }) })).toBe("unsupported");
    const iphone = nav({ userAgent: "iPhone", standalone: true });
    delete (iphone as { serviceWorker?: unknown }).serviceWorker;
    expect(pushSupport({ win: {} as never, nav: iphone })).toBe("unsupported");
  });

  it("reads the public key from the function and refuses a bad answer", async () => {
    const ok = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ publicKey: "KEY" }) });
    await expect(fetchPushPublicKey("https://x.supabase.co/", ok as never)).resolves.toBe("KEY");
    expect(ok).toHaveBeenCalledWith("https://x.supabase.co/functions/v1/push-notify?key=1");
    await expect(fetchPushPublicKey("https://x", vi.fn().mockResolvedValue({ ok: false }) as never)).rejects.toThrow("aren't available");
    await expect(fetchPushPublicKey("https://x", vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) as never)).rejects.toThrow("aren't available");
  });
});
