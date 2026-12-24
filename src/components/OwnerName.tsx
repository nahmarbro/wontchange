import type { ReactNode } from "react";
import { readableOn } from "@/components/StaffRoleBadge";
import { ownerColors } from "@/lib/owner";
import { lookColor, nameClass, useLookPick } from "@/lib/looks";
import { useAnyLook } from "@/lib/tags";

/** Somebody's name. The owner's and co-owners' move through their colors and can carry a tag, and so can members the owner gave one to. */
export function OwnerName({ userId, children, tag = true, className = "truncate" }: { userId: string; children: ReactNode; tag?: boolean; className?: string }) {
  const look = useAnyLook()(userId), own = useLookPick(userId), style = nameClass(own);
  if (!look) return <span className={`${className}${style && ` ${style}`}`} style={lookColor(own)}>{children}</span>;
  return <><span className={`${className} ${look.name ? "wc-owner-name" : ""} ${style}`} style={{ ...lookColor(own), ...ownerColors(look) }}>{children}</span>{tag && look.tag && <span className="shrink-0 rounded px-1.5 py-px font-sans text-[10px] font-bold leading-4 tracking-wide" style={{ background: look.colors[1], color: readableOn(look.colors[1]) }}>{look.tag}</span>}</>;
}
