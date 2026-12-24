import { lazy, Suspense, useEffect } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { leaveLive, useLiveDock } from "@/lib/live-dock";
import { useUser } from "@/lib/session";

const LiveRoom = lazy(() => import("@/components/Live").then((m) => ({ default: m.LiveRoom })));

/** Keeps your live going on every page: full size on its own page, a small window everywhere else. */
export function LiveDock() {
  const { user, ready } = useUser();
  const { id, turn } = useLiveDock();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  // Plain links reload the whole app, which would hang up. While you're in a live, follow them without reloading.
  useEffect(() => {
    if (!id) return;
    const follow = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a");
      if (!link?.href || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const to = new URL(link.href);
      if (to.origin !== location.origin || (to.hash && to.pathname === location.pathname)) return;
      e.preventDefault();
      router.history.push(to.pathname + to.search + to.hash);
    };
    window.addEventListener("click", follow);
    return () => window.removeEventListener("click", follow);
  }, [id, router]);
  const signedOut = ready && !user;
  useEffect(() => { if (signedOut) leaveLive(); }, [signedOut]);
  if (!user || !id) return null;
  return <Suspense fallback={null}><LiveRoom key={`${user.id} ${id} ${turn}`} liveId={id} userId={user.id} mini={path.replace(/\/$/, "") !== `/live/${id}`} /></Suspense>;
}
