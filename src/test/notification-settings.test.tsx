import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NotificationSettings } from "@/components/NotificationSettings";
import { TurnOnAlerts } from "@/components/TurnOnAlerts";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), prefs: null as unknown, readError: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq"]) b[k] = () => b;
      b.maybeSingle = () => Promise.resolve(mocks.readError ? { data: null, error: { message: "x" } } : { data: mocks.prefs, error: null });
      return b;
    },
  },
}));

const sub = { endpoint: "https://push.example/abc", toJSON: () => ({ endpoint: "https://push.example/abc", keys: { p256dh: "P".repeat(30), auth: "A".repeat(16) } }), unsubscribe: vi.fn().mockResolvedValue(true) };
let existing: typeof sub | null;
const pushManager = { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => { existing = sub; return sub; }) };
const registration = { pushManager, showNotification: vi.fn().mockResolvedValue(undefined) };

const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NotificationSettings userId="u1" /></QueryClientProvider>);

beforeEach(() => {
  existing = null;
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.prefs = null;
  mocks.readError = false;
  sub.unsubscribe.mockClear();
  registration.showNotification.mockClear();
  pushManager.subscribe.mockClear();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: vi.fn(async () => registration), ready: Promise.resolve(registration), getRegistration: vi.fn(async () => registration) } });
  (window as unknown as Record<string, unknown>).PushManager = class {};
  class N { static permission: NotificationPermission = "default"; static requestPermission = vi.fn(async () => { N.permission = "granted"; return "granted" as NotificationPermission; }); }
  (window as unknown as Record<string, unknown>).Notification = N;
  (globalThis as unknown as Record<string, unknown>).Notification = N;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ publicKey: "AQID" }) })));
});
afterEach(() => { vi.unstubAllGlobals(); });

it("turns notifications on: asks permission, subscribes this device and saves it through the checked function", async () => {
  wrap();
  const toggle = await screen.findByRole("switch", { name: "Push notifications on this device" });
  await waitFor(() => expect(toggle).not.toBeDisabled());
  expect(toggle).toHaveAttribute("aria-checked", "false");
  fireEvent.click(toggle);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_push_subscribe", { p_endpoint: "https://push.example/abc", p_p256dh: "P".repeat(30), p_auth: "A".repeat(16) }));
  expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
  expect(await screen.findByRole("status")).toHaveTextContent("on for this device");
});

it("turns notifications off for this device", async () => {
  existing = sub;
  wrap();
  const toggle = await screen.findByRole("switch", { name: "Push notifications on this device" });
  await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
  fireEvent.click(toggle);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_push_unsubscribe", { p_endpoint: "https://push.example/abc" }));
  expect(sub.unsubscribe).toHaveBeenCalled();
});

it("shows the reason and subscribes nothing when permission is refused", async () => {
  (window.Notification as unknown as { requestPermission: unknown }).requestPermission = vi.fn(async () => "denied");
  wrap();
  const toggle = await screen.findByRole("switch", { name: "Push notifications on this device" });
  await waitFor(() => expect(toggle).not.toBeDisabled());
  fireEvent.click(toggle);
  expect(await screen.findByRole("alert")).toHaveTextContent("blocked");
  expect(pushManager.subscribe).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("undoes the browser subscription when the server refuses the device", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: "You can turn notifications on for up to 5 devices. Turn one off first." } });
  wrap();
  const toggle = await screen.findByRole("switch", { name: "Push notifications on this device" });
  await waitFor(() => expect(toggle).not.toBeDisabled());
  fireEvent.click(toggle);
  expect(await screen.findByRole("alert")).toHaveTextContent("up to 5 devices");
  expect(sub.unsubscribe).toHaveBeenCalled();
});

it("saves what to be notified about through the checked function, defaulting both on", async () => {
  wrap();
  const messages = await screen.findByRole("switch", { name: "Messages" });
  await waitFor(() => expect(messages).not.toBeDisabled());
  expect(messages).toHaveAttribute("aria-checked", "true");
  fireEvent.click(messages);
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_set_push_prefs", { p_messages: false, p_posts: true }));
  await waitFor(() => expect(screen.getByRole("switch", { name: "Messages" })).toHaveAttribute("aria-checked", "false"));
});

it("shows saved preferences and a friendly error if they can't load", async () => {
  mocks.prefs = { messages: false, posts: true };
  const first = wrap();
  await waitFor(() => expect(screen.getByRole("switch", { name: "Messages" })).toHaveAttribute("aria-checked", "false"));
  first.unmount();
  mocks.readError = true;
  wrap();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
});

it("sends a local test notification when notifications are on", async () => {
  existing = sub;
  wrap();
  fireEvent.click(await screen.findByRole("button", { name: "SEND A TEST" }));
  await waitFor(() => expect(registration.showNotification).toHaveBeenCalled());
});

it("explains what to do on an iPhone that hasn't added the app to the Home Screen", async () => {
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: undefined });
  delete (window as unknown as Record<string, unknown>).PushManager;
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" });
  wrap();
  expect(await screen.findByText(/Add to Home Screen/)).toBeInTheDocument();
});

const card = () => render(<QueryClientProvider client={new QueryClient()}><TurnOnAlerts /></QueryClientProvider>);
it("asks once on the feed, signs the device up, and stays away after", async () => {
  localStorage.clear();
  const first = card();
  fireEvent.click(await screen.findByText("Turn on"));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("wc65_push_subscribe", expect.objectContaining({ p_endpoint: "https://push.example/abc" })));
  await waitFor(() => expect(screen.queryByText("Turn on")).toBeNull());
  first.unmount(); existing = null;
  card();
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.queryByText("Know when your friends go live")).toBeNull();
});

it("doesn't ask people who already have alerts on, and can be closed for good", async () => {
  localStorage.clear(); existing = sub;
  const on = card();
  await new Promise((r) => setTimeout(r, 30));
  expect(on.container).toBeEmptyDOMElement();
  on.unmount(); existing = null;
  const off = card();
  fireEvent.click(await screen.findByLabelText("Close"));
  expect(off.container).toBeEmptyDOMElement();
  expect(localStorage.getItem("wc-alerts-card")).toBe("closed");
});
