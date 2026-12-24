import { useMutation } from "@tanstack/react-query";
import { Phone, Video } from "lucide-react";
import { toast } from "sonner";
import { placeCall } from "@/components/useCall";
import { useCallDock } from "@/lib/call-dock";
import type { CallPeer } from "@/lib/calls";

/** Voice and video call, at the top of a direct message. */
export function CallButtons({ chatId, peer }: { chatId: string; peer: CallPeer }) {
  const call = useCallDock();
  const start = useMutation({ mutationFn: (video: boolean) => placeCall(chatId, peer, video), onError: (e) => { toast.error(e instanceof Error ? e.message : "The call didn't start. Try again."); } });
  const off = start.isPending || !!call;
  return <>
    <button type="button" className="wc6-icon" aria-label={`Voice call ${peer.username}`} disabled={off} onClick={() => start.mutate(false)}><Phone aria-hidden size={19} /></button>
    <button type="button" className="wc6-icon" aria-label={`Video call ${peer.username}`} disabled={off} onClick={() => start.mutate(true)}><Video aria-hidden size={21} /></button>
  </>;
}
