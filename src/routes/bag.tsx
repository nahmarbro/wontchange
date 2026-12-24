import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BagView } from "@/components/BagView";
import { useBag } from "@/lib/bag";
import { checkoutStatus, orderPaid, startCheckout } from "@/lib/checkout.functions";
import { useUser } from "@/lib/session";

export const Route = createFileRoute("/bag")({
  validateSearch: (search: Record<string, unknown>): { order?: string } => (typeof search.order === "string" ? { order: search.order } : {}),
  head: () => ({ meta: [{ title: "Your bag — WONTCHANGE" }, { name: "description", content: "What you picked from the WONTCHANGE shop." }] }),
  component: BagPage,
});

function BagPage() {
  const { order } = Route.useSearch();
  const { user } = useUser();
  const { lines, ready, setQty, clear } = useBag();
  const [busy, setBusy] = useState(false);
  const getStatus = useServerFn(checkoutStatus), start = useServerFn(startCheckout), check = useServerFn(orderPaid);
  const status = useQuery({ queryKey: ["checkout-status"], queryFn: () => getStatus(), staleTime: 60_000 });
  const paid = useQuery({ queryKey: ["order-paid", order], enabled: !!order && !!user, queryFn: () => check({ data: { order: order! } }), staleTime: Infinity });

  // Coming back with the phone's back button can show this page as it was left.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  // Empty the bag once per order, so refreshing the thank-you page can't empty a new bag.
  const done = useRef(false);
  useEffect(() => {
    if (!order || !ready || !paid.data?.paid || done.current) return;
    done.current = true;
    try {
      if (localStorage.getItem("wc-last-order") === order) return;
      localStorage.setItem("wc-last-order", order);
    } catch { /* Private mode. */ }
    clear();
  }, [order, ready, paid.data, clear]);

  const checkout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      window.location.assign((await start({ data: { lines } })).url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout had a problem. Try again.");
      setBusy(false);
    }
  };

  if (order && paid.data?.paid) return (
    <main className="mx-auto grid max-w-xl justify-items-center gap-5 px-6 py-20 text-center">
      <h1 className="font-display text-4xl font-extrabold leading-none sm:text-6xl">IT'S YOURS.</h1>
      <p role="status">Payment went through. Orders ship within 1 to 3 business days.</p>
      <p className="text-sm text-muted-foreground">Wrong address or a question? Email <a className="underline" href="mailto:wewontchange@yahoo.com">wewontchange@yahoo.com</a>.</p>
      <Link to="/shop" className="grid min-h-12 place-items-center rounded-full bg-foreground px-8 text-sm font-bold text-background">Back to the shop</Link>
    </main>
  );
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-12 sm:py-10">
      <h1 className="font-display text-[clamp(2.25rem,11vw,6rem)] font-extrabold leading-[0.85] tracking-tight">YOUR BAG.</h1>
      {order && paid.isLoading && <p role="status" className="mt-4 text-sm">Checking your payment…</p>}
      {order && (paid.isError || paid.data?.paid === false) && <p role="alert" className="mt-4 rounded-2xl border border-border p-4 text-sm">We couldn't confirm that payment yet. Before you pay again, check your email or bank for it.</p>}
      {status.isError && <p role="alert" className="mt-4 text-sm">Checkout didn't load. <button type="button" className="min-h-11 underline" onClick={() => void status.refetch()}>Try again</button></p>}
      {ready && <BagView lines={lines} status={status.data ?? null} signedIn={!!user} busy={busy} onQty={setQty} onCheckout={() => void checkout()} />}
    </main>
  );
}
