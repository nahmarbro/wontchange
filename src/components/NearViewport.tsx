import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * Mounts its children only once they are close to the screen. A feed card's footer (follow, pin, rating, comments...)
 * makes several requests of its own, and 60 cards doing that at once starves the connection, so chat and other pages
 * stall behind them. Where the browser cannot tell what is on screen, the children render straight away.
 */
export function NearViewport({ children, minHeight = 160, margin = "700px 0px" }: { children: ReactNode; minHeight?: number; margin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const node = ref.current;
    if (near || !node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: margin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near, margin]);
  return (
    <div ref={ref} style={near ? undefined : { minHeight }}>
      {near ? children : null}
    </div>
  );
}
