import { cleanBag, productById, type BagLine } from "./bag";

const NAMES = ["STRIPE_SECRET_KEY", "SHOP_SHIPPING_CENTS"] as const;

/** Both live in the Worker's settings. The key never reaches the browser. */
export async function shopSettings() {
  const found: Partial<Record<(typeof NAMES)[number], string>> = {};
  for (const name of NAMES) found[name] = process.env[name];
  if (NAMES.some((name) => !found[name])) {
    try {
      const specifier = "cloudflare:" + "workers";
      const { env } = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> };
      for (const name of NAMES) if (typeof env?.[name] === "string") found[name] = env[name] as string;
    } catch {
      // Not running on Cloudflare (tests, local node).
    }
  }
  return readSettings(found.STRIPE_SECRET_KEY, found.SHOP_SHIPPING_CENTS);
}

/** No shipping price means no checkout: nobody should be charged a guess. "0" is free shipping. */
export function readSettings(key?: string, shipping?: string) {
  const secret = key?.trim() ?? "", cents = shipping?.trim() ?? "";
  if (!/^(sk|rk)_(test|live)_\w+$/.test(secret) || !/^\d{1,5}$/.test(cents)) return null;
  return { secret, test: /^.._test_/.test(secret), shippingCents: Number(cents) };
}

/** Prices come from the catalog here, never from the browser. */
export function checkoutForm(input: { lines: BagLine[]; origin: string; userId: string; email?: string; notes?: string; shippingCents: number }) {
  const lines = cleanBag(input.lines);
  if (!lines.length || lines.length !== input.lines.length) throw new Error("Something in your bag isn't in the shop anymore. Refresh and try again.");
  const form = new URLSearchParams({
    mode: "payment",
    success_url: `${input.origin}/bag?order={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.origin}/bag`,
    client_reference_id: input.userId,
    "shipping_address_collection[allowed_countries][0]": "US",
    "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
    "shipping_options[0][shipping_rate_data][display_name]": input.shippingCents ? "Shipping" : "Free shipping",
    "shipping_options[0][shipping_rate_data][fixed_amount][amount]": String(input.shippingCents),
    "shipping_options[0][shipping_rate_data][fixed_amount][currency]": "usd",
  });
  // No payment_method_types on purpose: Stripe then shows every method turned on in its dashboard.
  if (input.email) form.set("customer_email", input.email);
  lines.forEach((line, i) => {
    const p = productById(line.id)!, at = `line_items[${i}]`, detail = `${p.color} / ${line.size}`;
    form.set(`${at}[quantity]`, String(line.qty));
    form.set(`${at}[price_data][currency]`, "usd");
    form.set(`${at}[price_data][unit_amount]`, String(p.priceCents));
    form.set(`${at}[price_data][product_data][name]`, `${p.name} (${line.size})`);
    form.set(`${at}[price_data][product_data][description]`, detail);
    if (input.origin.startsWith("https://")) form.set(`${at}[price_data][product_data][images][0]`, input.origin + p.image);
    // Shown on the payment in Stripe, so the order can be packed from there.
    form.set(`payment_intent_data[metadata][item_${i + 1}]`, `${line.qty} x ${p.name}, ${detail}`);
  });
  // Stripe allows 500 characters in each note.
  const notes = input.notes?.trim() ?? "";
  for (let i = 0; i * 500 < notes.length && i < 2; i++) form.set(`payment_intent_data[metadata][delivery_notes_${i + 1}]`, notes.slice(i * 500, (i + 1) * 500));
  return form;
}

type Session = { url?: string; payment_status?: string; client_reference_id?: string; error?: { type?: string; code?: string } };
export async function stripe(secret: string, path: string, form?: URLSearchParams): Promise<Session> {
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
    method: form ? "POST" : "GET",
    headers: { authorization: `Bearer ${secret}` },
    ...(form ? { body: form } : {}),
  });
  const reply = (await response.json().catch(() => ({}))) as Session;
  if (!response.ok) {
    console.error("[shop] Stripe refused", response.status, reply.error?.type, reply.error?.code);
    throw new Error("Checkout had a problem. You weren't charged. Try again.");
  }
  return reply;
}
