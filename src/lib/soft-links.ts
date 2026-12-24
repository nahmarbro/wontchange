import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";

/** Plain links reload the whole app, which would hang up. While you're in a live or on a call, this follows them without reloading. */
export function useSoftLinks(on: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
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
  }, [on, router]);
}
