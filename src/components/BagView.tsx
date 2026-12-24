import { Link } from "@tanstack/react-router";
import { Minus, Plus, X } from "lucide-react";
import { bagTotal, MAX_QTY, productById, type BagLine } from "@/lib/bag";
import { formatPrice } from "@/lib/catalog";

export type ShopStatus = { open: true; test: boolean; shippingCents: number } | { open: false };
const big = "grid min-h-14 w-full place-items-center rounded-full bg-foreground px-6 text-sm font-bold text-background transition-transform active:scale-95 disabled:opacity-50";
const step = "grid size-11 place-items-center rounded-full border border-border transition-transform active:scale-90 disabled:opacity-30";

export function BagView({ lines, status, signedIn, busy, onQty, onCheckout }: {
  lines: BagLine[]; status: ShopStatus | null; signedIn: boolean; busy: boolean;
  onQty: (id: string, size: string, qty: number) => void; onCheckout: () => void;
}) {
  if (!lines.length) return (
    <div className="mt-8 grid justify-items-center gap-5 rounded-3xl border border-border px-6 py-16 text-center">
      <p className="text-lg font-bold">Nothing in here yet.</p>
      <Link to="/shop" className="grid min-h-12 place-items-center rounded-full bg-foreground px-8 text-sm font-bold text-background">Go to the shop</Link>
    </div>
  );
  const items = bagTotal(lines);
  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <ul className="grid gap-3">
        {lines.map((line) => {
          const p = productById(line.id)!;
          return (
            <li key={`${line.id}-${line.size}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4 rounded-3xl border border-border p-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
              <img src={p.image} alt="" className="aspect-square w-full rounded-2xl bg-[#e6e6e6] object-contain p-1" />
              <div className="flex min-w-0 flex-col justify-between gap-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 pt-1">
                    <h2 className="text-sm font-bold uppercase leading-tight">{p.name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{line.size}, {p.color}</p>
                  </div>
                  <button type="button" aria-label={`Take out ${p.name}, ${line.size}`} onClick={() => onQty(line.id, line.size, 0)} className="grid size-11 shrink-0 place-items-center rounded-full"><X aria-hidden className="size-4" /></button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={`One less ${p.name}, ${line.size}`} onClick={() => onQty(line.id, line.size, line.qty - 1)} className={step}><Minus aria-hidden className="size-4" /></button>
                    <span className="w-8 text-center text-sm font-bold tabular-nums">{line.qty}</span>
                    <button type="button" aria-label={`One more ${p.name}, ${line.size}`} disabled={line.qty >= MAX_QTY} onClick={() => onQty(line.id, line.size, line.qty + 1)} className={step}><Plus aria-hidden className="size-4" /></button>
                  </div>
                  <p className="text-sm font-bold tabular-nums">{formatPrice(p.priceCents * line.qty)}</p>
                </div>
                {status?.open === false && <a href={p.store} target="_blank" rel="noopener noreferrer" className="grid min-h-11 place-items-center rounded-full bg-foreground px-4 text-center text-xs font-bold text-background">Buy on wontchange.com</a>}
              </div>
            </li>
          );
        })}
      </ul>
      <section aria-label="Total" className="grid gap-4 rounded-3xl border border-border p-5 lg:sticky lg:top-4">
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between"><dt>Items</dt><dd className="tabular-nums">{formatPrice(items)}</dd></div>
          {status?.open && <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{status.shippingCents ? formatPrice(status.shippingCents) : "Free"}</dd></div>}
          {status?.open && <div className="flex justify-between border-t border-border pt-3 text-lg font-bold"><dt>Total</dt><dd className="tabular-nums">{formatPrice(items + status.shippingCents)}</dd></div>}
        </dl>
        {status?.open === false && <p className="text-sm text-muted-foreground">Checkout in the app opens soon. For now, buy each one on wontchange.com and pick the same size there.</p>}
        {status?.open && (
          <>
            {status.test && <p role="note" className="rounded-2xl border border-border p-3 text-sm font-bold">Test mode. No real payments, and nothing ships.</p>}
            {signedIn
              ? <button type="button" disabled={busy} onClick={onCheckout} className={big}>{busy ? "Opening checkout…" : "Check out"}</button>
              : <Link to="/auth" className={big}>Sign in to check out</Link>}
            <p className="text-xs leading-relaxed text-muted-foreground">Pay with Apple Pay, card, or Cash App. Chime works too: use your Chime card or add it to Apple Pay. Ships in the US. All sales are final.</p>
          </>
        )}
      </section>
    </div>
  );
}
