import { lazy, Suspense, useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { leaveLive, useLiveDock } from "@/lib/live-dock";
import { useSoftLinks } from "@/lib/soft-links";
import { useUser } from "@/lib/session";

const LiveRoom = lazy(() => import("@/components/Live").then((m) => ({ default: m.LiveRoom })));

/** Keeps your live going on every page: full size on its own page, a small window everywhere else. */
export function LiveDock() {
  const { user, ready } = useUser();
  const { id, turn } = useLiveDock();
  const path = useRouterState({ select: (s) => s.location.pathname });
  useSoftLinks(!!id);
  const signedOut = ready && !user;
  useEffect(() => { if (signedOut) leaveLive(); }, [signedOut]);
  if (!user || !id) return null;
  return <Suspense fallback={null}><LiveRoom key={`${user.id} ${id} ${turn}`} liveId={id} userId={user.id} mini={path.replace(/\/$/, "") !== `/live/${id}`} /></Suspense>;
}
