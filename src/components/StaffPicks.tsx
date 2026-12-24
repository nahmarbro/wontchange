import { useQuery } from "@tanstack/react-query";
import { Crown, Sparkles } from "lucide-react";
import type { Board } from "@/lib/backstage";
import { circleRpc as rpc } from "@/lib/circle";

/** Mod of the week wears it on their profile. */
export function ModCrown({ userId }: { userId: string }) {
  const crown = useQuery({ queryKey: ["mod-crown"], queryFn: () => rpc<Board["crown"]>("wc92_crown"), staleTime: 60 * 60_000, retry: false }).data;
  if (!crown || crown.id !== userId) return null;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ffd400] px-3 py-1 text-xs font-bold text-black"><Crown aria-hidden className="size-3.5" />Mod of the week</span>;
}
export const SpotlightLabel = () => <p className="mb-2 flex w-fit items-center gap-1.5 rounded-full bg-[#ffd400] px-3 py-1.5 text-sm font-bold text-black"><Sparkles aria-hidden className="size-4" />Today's spotlight</p>;
