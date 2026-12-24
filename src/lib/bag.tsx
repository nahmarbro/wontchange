import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { products, type Product } from "./catalog";

export type BagLine = { id: string; size: string; qty: number };
export const MAX_QTY = 10;
export const MAX_LINES = 20;
const KEY = "wc-bag";

export const productById = (id: string): Product | undefined => products.find((p) => p.id === id);

/** Whatever was saved on the phone may be old: drop shirts and sizes the shop no longer has. */
export function cleanBag(value: unknown): BagLine[] {
  if (!Array.isArray(value)) return [];
  const lines: BagLine[] = [];
  for (const item of value as Partial<BagLine>[]) {
    const { id, size } = item ?? {};
    const qty = Math.floor(Number(item?.qty));
    if (typeof id !== "string" || typeof size !== "string" || !(qty >= 1) || !productById(id)?.sizes.includes(size)) continue;
    const same = lines.find((l) => l.id === id && l.size === size);
    if (same) same.qty = Math.min(MAX_QTY, same.qty + qty);
    else if (lines.length < MAX_LINES) lines.push({ id, size, qty: Math.min(MAX_QTY, qty) });
  }
  return lines;
}

export const bagCount = (lines: BagLine[]) => lines.reduce((n, l) => n + l.qty, 0);
export const bagTotal = (lines: BagLine[]) => lines.reduce((n, l) => n + (productById(l.id)?.priceCents ?? 0) * l.qty, 0);

const read = () => { try { return cleanBag(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { return []; } };

type Bag = {
  lines: BagLine[]; count: number; ready: boolean;
  add: (id: string, size: string) => void;
  setQty: (id: string, size: string, qty: number) => void;
  clear: () => void;
};
const BagContext = createContext<Bag>({ lines: [], count: 0, ready: false, add: () => {}, setQty: () => {}, clear: () => {} });

export function BagProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<BagLine[]>([]);
  const [ready, setReady] = useState(false);
  // The server can't see this device's bag, so it's read after the page is up.
  useEffect(() => {
    setLines(read()); setReady(true);
    const other = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setLines(read()); };
    window.addEventListener("storage", other);
    return () => window.removeEventListener("storage", other);
  }, []);
  const change = useCallback((next: (now: BagLine[]) => BagLine[]) => {
    const lines = cleanBag(next(read()));
    try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* Private mode: the bag lasts until the app closes. */ }
    setLines(lines);
  }, []);
  const bag = useMemo<Bag>(() => ({
    lines, ready, count: bagCount(lines),
    add: (id, size) => change((now) => [...now, { id, size, qty: 1 }]),
    setQty: (id, size, qty) => change((now) => now.map((l) => (l.id === id && l.size === size ? { ...l, qty: Math.min(MAX_QTY, qty) } : l))),
    clear: () => change(() => []),
  }), [lines, ready, change]);
  return <BagContext.Provider value={bag}>{children}</BagContext.Provider>;
}

export const useBag = () => useContext(BagContext);
