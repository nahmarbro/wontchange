import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { products, formatPrice, type Product } from "@/lib/catalog";
import { useBag } from "@/lib/bag";
import { useUser } from "@/lib/session";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { DeliveryInstructions } from "@/components/wontchange-v64-delivery";

export const Route = createFileRoute("/shop")({
  head: () => ({
    meta: [
      { title: "The Shop — WONTCHANGE" },
      { name: "description", content: "WONTCHANGE clothing and community favorites." },
      { property: "og:title", content: "The Shop — WONTCHANGE" },
      { property: "og:description", content: "WONTCHANGE clothing and community favorites." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Shop,
});

const FILTERS = [["all", "Everything"], ["under20", "Under $20"], ["low", "Lowest price"]] as const;

function Shop() {
  const { add, count } = useBag();
  const navigate = useNavigate();
  const { user } = useUser();
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [front, setFront] = useState(0);
  const [touched, setTouched] = useState(false);
  // The shirt up front changes by itself until somebody takes over.
  useEffect(() => {
    if (touched || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setFront((n) => (n + 1) % products.length); }, 3800);
    return () => clearInterval(t);
  }, [touched]);
  const turn = (by: number) => { setTouched(true); setFront((n) => (n + by + products.length) % products.length); };
  const star = products[front]!;
  const shown = filter === "under20" ? products.filter((p) => p.priceCents < 2000) : filter === "low" ? [...products].sort((a, b) => a.priceCents - b.priceCents) : products;
  const put = (p: Product, size: string) => { add(p.id, size); setOpen(null); toast.success(`${p.name} in ${size} is in your bag.`, { action: { label: "See bag", onClick: () => void navigate({ to: "/bag" }) } }); };
  const arrow = "absolute top-1/2 z-10 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black text-white transition-transform active:scale-90";

  return (
    <main className="mx-auto max-w-6xl px-4 py-5 sm:px-12 sm:py-10">
      <section aria-label="In the window" className="relative isolate overflow-hidden rounded-3xl bg-[#e6e6e6] text-black">
        <h1 className="px-5 pt-5 font-display text-[clamp(1.75rem,9.2vw,7rem)] font-extrabold leading-[0.85] tracking-tight sm:px-8 sm:pt-8">THE SHOP.</h1>
        <div className="relative">
          <button type="button" aria-label="Previous shirt" onClick={() => turn(-1)} className={`${arrow} left-3 sm:left-6`}><ChevronLeft aria-hidden className="size-5" /></button>
          <button type="button" aria-label={`Pick a size for ${star.name}`} onClick={() => { setTouched(true); setFilter("all"); setOpen(star.id); document.getElementById(`product-${star.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="block w-full">
            <img key={star.id} src={star.image} alt={star.name} className="wc-hang mx-auto aspect-square w-[78%] max-w-xl object-contain" />
          </button>
          <button type="button" aria-label="Next shirt" onClick={() => turn(1)} className={`${arrow} right-3 sm:right-6`}><ChevronRight aria-hidden className="size-5" /></button>
        </div>
        <div className="flex items-end justify-between gap-4 px-5 pb-5 sm:px-8 sm:pb-8">
          <p className="min-w-0 font-display text-lg font-extrabold uppercase leading-tight sm:text-3xl">{star.name}</p>
          <p className="shrink-0 rounded-full bg-black px-4 py-2 text-sm font-bold tabular-nums text-white">{formatPrice(star.priceCents)}</p>
        </div>
      </section>
      <div aria-hidden className="mt-3 overflow-hidden whitespace-pre rounded-full bg-foreground py-2.5 text-xs font-bold text-background"><span className="wc-tape-run inline-block">{"WONTCHANGE   ✕   A PLACE FOR CLOTHES   ✕   ".repeat(10)}</span></div>

      {count > 0 && <Link to="/bag" className="mt-3 flex min-h-12 items-center justify-between rounded-full border border-foreground px-5 text-sm font-bold"><span>Your bag</span><span className="tabular-nums">{count} {count === 1 ? "item" : "items"}</span></Link>}

      <div className="wc-feed-row -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Show">
        {FILTERS.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`min-h-11 shrink-0 rounded-full border px-5 text-[13px] font-bold transition-colors ${filter === id ? "border-foreground bg-foreground text-background" : "border-border"}`}>{label}</button>)}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-3">
        {shown.map((p) => {
          const picking = open === p.id;
          return (
            <article key={p.id} id={`product-${p.id}`} className="min-w-0">
              <div className="wc-rack relative overflow-hidden rounded-2xl bg-[#e6e6e6] text-black" data-open={picking}>
                <button type="button" aria-label={`Pick a size for ${p.name}`} aria-expanded={picking} onClick={() => setOpen(picking ? null : p.id)} className="block w-full"><img src={p.image} alt={p.name} loading="lazy" className="aspect-[4/5] w-full object-contain p-2" /></button>
                <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black px-2.5 py-1 text-xs font-bold tabular-nums text-white">{formatPrice(p.priceCents)}</span>
                {picking && (
                  <div className="wc-tg-rise absolute inset-x-2 bottom-2 rounded-2xl bg-black p-2 text-white">
                    <p className="px-1 pb-2 text-xs">Pick a size to put it in your bag</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {p.sizes.map((s) => <button key={s} type="button" onClick={() => put(p, s)} className="min-h-11 rounded-xl bg-white text-sm font-bold text-black transition-transform active:scale-90">{s}</button>)}
                    </div>
                  </div>
                )}
              </div>
              <h2 className="mt-3 text-sm font-bold uppercase leading-tight sm:text-base">{p.name}</h2>
              {!picking && <button type="button" onClick={() => setOpen(p.id)} className="mt-3 min-h-11 w-full rounded-full bg-primary text-xs font-bold text-primary-foreground transition-transform active:scale-95">Pick a size</button>}
            </article>
          );
        })}
      </div>
      <DeliveryInstructions client={supabase} userId={user?.id ?? null} Button={Button} />
    </main>
  );
}
