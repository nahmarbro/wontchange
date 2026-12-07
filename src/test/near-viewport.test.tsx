import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NearViewport } from "@/components/NearViewport";

afterEach(() => vi.unstubAllGlobals());

it("does not mount a card's footer until it is close to the screen, then keeps it mounted", () => {
  const callbacks: IntersectionObserverCallback[] = [];
  let margin: string | undefined;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) { callbacks.push(cb); margin = o?.rootMargin; }
    observe() {}
    disconnect() {}
  });
  const mounted = vi.fn();
  const Probe = () => { mounted(); return <p>footer</p>; };
  render(<NearViewport><Probe /></NearViewport>);
  expect(screen.queryByText("footer")).toBeNull();
  expect(mounted).not.toHaveBeenCalled();
  expect(margin).toBe("700px 0px");
  act(() => callbacks[0]([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
  expect(screen.queryByText("footer")).toBeNull();
  act(() => callbacks[0]([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
  expect(screen.getByText("footer")).toBeInTheDocument();
});

it("renders straight away where the browser cannot tell what is on screen", () => {
  vi.stubGlobal("IntersectionObserver", undefined);
  render(<NearViewport><p>footer</p></NearViewport>);
  expect(screen.getByText("footer")).toBeInTheDocument();
});
