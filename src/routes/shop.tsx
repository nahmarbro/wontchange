import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { products, formatPrice } from "@/lib/catalog";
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

const SIZES = ["S", "M", "L", "XL"];

function Shop() {
  const { add } = useBag();
  const { user } = useUser();
  const [open, setOpen] = useState<string | null>(null);

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-12">
      <h1 className="font-display text-6xl font-extrabold leading-none tracking-tight sm:text-7xl">THE SHOP.</h1>
      <p className="mt-4 text-sm text-muted-foreground">WONTCHANGE clothing and community favorites.</p>
      <div className="mt-8 grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p, i) => (
          <div key={p.id}>
            <div className="bg-muted">
              <img src={p.image} alt={p.name} loading={i < 3 ? "eager" : "lazy"} className="aspect-[4/5] w-full object-contain" />
            </div>
            <h2 className="mt-4 font-bold uppercase">{p.name}</h2>
            <p className="mt-1 text-sm">{formatPrice(p.priceCents)}</p>
            {open === p.id ? (
              <div className="mt-4 grid grid-cols-4 gap-2">
                {SIZES.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      add();
                      setOpen(null);
                    }}
                    className="rounded-full border border-border py-2 text-xs font-bold hover:bg-primary hover:text-primary-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : (
              <button onClick={() => setOpen(p.id)} className="mt-4 w-full rounded-full bg-primary py-3 text-xs font-bold tracking-wider text-primary-foreground">
                VIEW OPTIONS
              </button>
            )}
          </div>
        ))}
      </div>
      <DeliveryInstructions client={supabase} userId={user?.id ?? null} Button={Button} />
    </main>
  );
}
