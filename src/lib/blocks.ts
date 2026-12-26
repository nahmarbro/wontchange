import { useEffect, useMemo } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/lib/session";

const CHANGED = "wc-blocks-changed";
/** Say this after blocking or unblocking somebody, so their things disappear or come back right away. */
export const blocksChanged = () => { window.dispatchEvent(new Event(CHANGED)); };

/** Everybody you blocked, and everybody who blocked you. */
export const blocksQuery = (userId: string) => queryOptions({
  queryKey: ["blocks", userId], enabled: !!userId, staleTime: 5 * 60_000, retry: 1,
  queryFn: async () => {
    const { data, error } = await supabase.from("wc3_blocks" as never).select("blocker_id, blocked_id").or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
    if (error) throw error;
    return ((data ?? []) as unknown as { blocker_id: string; blocked_id: string }[]).map((b) => (b.blocker_id === userId ? b.blocked_id : b.blocker_id));
  },
});

/** Leaves out anything made by somebody on either side of a block. `by` says whose it is. */
export function useUnblockedFor(userId: string | null) {
  const ids = useQuery(blocksQuery(userId ?? "")).data;
  return useMemo(() => {
    const blocked = new Set(ids);
    return { blocked, keep: <T,>(list: T[], by: (item: T) => string | null | undefined) => (blocked.size ? list.filter((item) => !blocked.has(by(item) ?? "")) : list) };
  }, [ids]);
}

export function useUnblocked() {
  const { user } = useUser();
  return useUnblockedFor(user?.id ?? null);
}

/** Sits once at the top of the app. */
export function BlockWatch() {
  const qc = useQueryClient();
  useEffect(() => {
    const again = () => { void qc.invalidateQueries({ queryKey: ["blocks"] }); };
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
  }, [qc]);
  return null;
}
