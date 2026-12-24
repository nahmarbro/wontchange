import type { ReactNode } from "react";
import { ownerColors, useOwnerLook } from "@/lib/owner";

/** Somebody's name. The owner's moves through their colors and can carry a tag. */
export function OwnerName({ userId, children, tag = true, className = "truncate" }: { userId: string; children: ReactNode; tag?: boolean; className?: string }) {
  const look = useOwnerLook();
  if (!look || look.id !== userId) return <span className={className}>{children}</span>;
  return <><span className={`${className} ${look.name ? "wc-owner-name" : ""}`} style={ownerColors(look)}>{children}</span>{tag && look.tag && <span className="shrink-0 rounded px-1.5 py-px font-sans text-[10px] font-bold leading-4 tracking-wide text-black" style={{ background: look.colors[1] }}>{look.tag}</span>}</>;
}
