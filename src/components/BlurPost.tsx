import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { blurRpc, type BlurWhy } from "@/lib/blur";
import { cachedRole } from "@/lib/role-cache";

/** For staff: blurs a post the checker missed, or takes the blur off one it got wrong. */
export function BlurPost({ postId, blur }: { postId: string; blur: BlurWhy | null }) {
  const qc = useQueryClient();
  const [staff, setStaff] = useState(false);
  useEffect(() => {
    let on = true;
    void cachedRole(supabase as any, "wc3_my_role").then((role) => { if (on) setStaff(["owner", "admin", "moderator"].includes(role ?? "")); }, () => undefined);
    return () => { on = false; };
  }, []);
  const mark = useMutation({
    mutationFn: (why: BlurWhy | null) => blurRpc("wc102_mark", { p_post: postId, p_why: why }),
    onSuccess: (_, why) => { toast.success(why ? "Blurred." : "The blur is off."); void qc.invalidateQueries(); },
    onError: (e) => toast.error(e.message),
  });
  if (!staff) return null;
  const pill = "min-h-9 rounded-full border border-border px-4 text-xs font-bold disabled:opacity-50";
  return blur ? <button type="button" disabled={mark.isPending} onClick={() => mark.mutate(null)} className={pill}>Take off the blur</button> : <>
    <button type="button" disabled={mark.isPending} onClick={() => mark.mutate("revealing")} className={pill}>Blur: revealing</button>
    <button type="button" disabled={mark.isPending} onClick={() => mark.mutate("drugs")} className={pill}>Blur: drugs</button>
  </>;
}
