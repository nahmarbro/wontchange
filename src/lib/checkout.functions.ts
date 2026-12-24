import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_LINES, MAX_QTY } from "./bag";

export const checkoutStatus = createServerFn({ method: "GET" }).handler(async () => {
  const settings = await (await import("./checkout.server")).shopSettings();
  return settings ? { open: true as const, test: settings.test, shippingCents: settings.shippingCents } : { open: false as const };
});

export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    lines: z.array(z.object({ id: z.string().max(60), size: z.string().max(10), qty: z.number().int().min(1).max(MAX_QTY) })).min(1).max(MAX_LINES),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { checkoutForm, shopSettings, stripe } = await import("./checkout.server");
    const settings = await shopSettings();
    if (!settings) throw new Error("Checkout isn't open yet.");
    // Notes are a nice extra: the order still goes through if they can't be read.
    const saved = await (context.supabase as unknown as SupabaseClient).from("wc64_delivery_instructions").select("instructions").eq("user_id", context.userId).maybeSingle();
    const email = (context.claims as { email?: unknown }).email;
    const session = await stripe(settings.secret, "", checkoutForm({
      lines: data.lines, origin: new URL(getRequest().url).origin, userId: context.userId, shippingCents: settings.shippingCents,
      ...(typeof email === "string" && email ? { email } : {}),
      ...(typeof saved.data?.instructions === "string" ? { notes: saved.data.instructions } : {}),
    }));
    if (!session.url) throw new Error("Checkout had a problem. You weren't charged. Try again.");
    return { url: session.url };
  });

/** Asks Stripe, so opening the thank-you link by hand never counts as paying. */
export const orderPaid = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ order: z.string().regex(/^cs_(test|live)_\w{10,200}$/) }).parse(input))
  .handler(async ({ data, context }) => {
    const { shopSettings, stripe } = await import("./checkout.server");
    const settings = await shopSettings();
    if (!settings) throw new Error("Checkout isn't open yet.");
    const session = await stripe(settings.secret, `/${data.order}`);
    return { paid: session.client_reference_id === context.userId && session.payment_status === "paid" };
  });
