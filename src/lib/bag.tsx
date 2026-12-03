import { createContext, useContext, useState, type ReactNode } from "react";

const BagContext = createContext<{ count: number; add: () => void }>({ count: 0, add: () => {} });

export function BagProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  return <BagContext.Provider value={{ count, add: () => setCount((c) => c + 1) }}>{children}</BagContext.Provider>;
}

export const useBag = () => useContext(BagContext);
