import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to, ...p }: { children: React.ReactNode; to: string }) => <a {...p} href={to}>{children}</a> }));
import { BagView } from "@/components/BagView";
import { BagProvider, cleanBag, useBag } from "@/lib/bag";
import { products } from "@/lib/catalog";
import { checkoutForm, readSettings } from "@/lib/checkout.server";

beforeEach(() => localStorage.clear());
const line = { id: "too-fly", size: "M", qty: 2 };
const view = (more: Partial<React.ComponentProps<typeof BagView>> = {}) => <BagView lines={[line]} status={{ open: true, test: false, shippingCents: 500 }} signedIn busy={false} onQty={vi.fn()} onCheckout={vi.fn()} {...more} />;

it("drops anything the shop doesn't sell and joins the same shirt and size", () => {
  expect(cleanBag([line, line, { id: "too-fly", size: "S", qty: 1 }, { id: "nope", size: "M", qty: 1 }, { ...line, qty: -1 }, null])).toEqual([{ ...line, qty: 4 }]);
  expect(cleanBag([{ ...line, qty: 99 }])[0]!.qty).toBe(10);
  expect(cleanBag("junk")).toEqual([]);
});
it("keeps the bag after the app closes", () => {
  const Probe = () => { const b = useBag(); return <><p>{b.count} in bag</p><button onClick={() => b.add("hang-tee", "L")}>add</button><button onClick={() => b.setQty("hang-tee", "L", 0)}>out</button></>; };
  const first = render(<BagProvider><Probe /></BagProvider>);
  act(() => { fireEvent.click(screen.getByText("add")); });
  act(() => { fireEvent.click(screen.getByText("add")); });
  first.unmount();
  render(<BagProvider><Probe /></BagProvider>);
  expect(screen.getByText("2 in bag")).toBeInTheDocument();
  act(() => { fireEvent.click(screen.getByText("out")); });
  expect(screen.getByText("0 in bag")).toBeInTheDocument();
});
it("charges the shop's price, whatever the browser says", () => {
  const form = checkoutForm({ lines: [{ ...line, priceCents: 1 } as typeof line], origin: "https://app.wontchange.com", userId: "u", shippingCents: 500, notes: "x".repeat(700) });
  expect(form.get("line_items[0][price_data][unit_amount]")).toBe("3000");
  expect(form.get("line_items[0][quantity]")).toBe("2");
  expect(form.get("payment_intent_data[metadata][item_1]")).toBe("2 x Too Fly To Die Tee, Classic Black / M");
  expect(form.get("payment_intent_data[metadata][delivery_notes_2]")).toHaveLength(200);
  expect(form.get("success_url")).toBe("https://app.wontchange.com/bag?order={CHECKOUT_SESSION_ID}");
  expect([...form.keys()].some((k) => k.startsWith("payment_method_types"))).toBe(false);
  expect(() => checkoutForm({ lines: [{ id: "too-fly", size: "S", qty: 1 }], origin: "", userId: "u", shippingCents: 0 })).toThrow(/isn't in the shop/);
});
it("stays closed without a secret key and a shipping price", () => {
  expect(readSettings("sk_live_abc")).toBeNull();
  expect(readSettings("pk_live_abc", "0")).toBeNull();
  expect(readSettings(" rk_test_abc ", "0")).toEqual({ secret: "rk_test_abc", test: true, shippingCents: 0 });
  expect(readSettings("sk_live_abc", "500")?.test).toBe(false);
});
it("shows the total and checks out, or sends people to sign in or to the store", () => {
  const go = vi.fn(), qty = vi.fn();
  const { rerender } = render(view({ onCheckout: go, onQty: qty }));
  expect(screen.getByText("$65.00")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Check out")); expect(go).toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Take out Too Fly To Die Tee, M")); expect(qty).toHaveBeenCalledWith("too-fly", "M", 0);
  rerender(view({ signedIn: false }));
  expect(screen.getByText("Sign in to check out")).toHaveAttribute("href", "/auth");
  rerender(view({ status: { open: false } }));
  expect(screen.queryByText("Check out")).toBeNull();
  expect(screen.getByText("Buy on wontchange.com")).toHaveAttribute("href", "https://wontchange.com/store/p/too-fly-to-die-tee");
});
it("has a store page and at least one size for everything", () => {
  for (const p of products) { expect(p.sizes.length).toBeGreaterThan(0); expect(p.store).toMatch(/^https:\/\/wontchange\.com\/store\/p\//); }
});
