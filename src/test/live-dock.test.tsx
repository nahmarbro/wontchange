import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ path: "/live/one", push: vi.fn(), user: { id: "me" } as { id: string } | null, mounts: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ history: { push: h.push } }), useRouterState: ({ select }: { select: (s: unknown) => unknown }) => select({ location: { pathname: h.path } }) }));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: h.user, ready: true }) }));
vi.mock("@/components/Live", async () => {
  const { useEffect } = await import("react");
  return { LiveRoom: ({ liveId, mini }: { liveId: string; mini: boolean }) => { useEffect(() => { h.mounts(liveId); }, [liveId]); return <p>{liveId} {mini ? "small" : "full"}</p>; } };
});
import { LiveDock } from "@/components/LiveDock";
import { joinLive, leaveLive } from "@/lib/live-dock";

beforeEach(() => { act(() => leaveLive()); h.path = "/live/one"; h.user = { id: "me" }; h.mounts.mockClear(); h.push.mockClear(); });

it("keeps the same live going while you look around, and stops when you sign out", async () => {
  const page = render(<LiveDock />);
  expect(page.container).toBeEmptyDOMElement();
  act(() => joinLive("one"));
  expect(await screen.findByText("one full")).toBeInTheDocument();
  h.path = "/explore"; page.rerender(<LiveDock />);
  expect(screen.getByText("one small")).toBeInTheDocument();
  expect(h.mounts).toHaveBeenCalledTimes(1);
  h.user = null; page.rerender(<LiveDock />);
  expect(page.container).toBeEmptyDOMElement();
  h.user = { id: "someone-else" }; page.rerender(<LiveDock />);
  expect(page.container).toBeEmptyDOMElement();
});

it("follows plain links without reloading the app during a live, and leaves other links alone", async () => {
  render(<><LiveDock /><a href="/together?tab=mail">mail</a><a href="https://example.com/">away</a></>);
  const stay = (e: Event) => e.preventDefault();
  act(() => joinLive("one"));
  await screen.findByText("one full");
  fireEvent.click(screen.getByText("mail"));
  expect(h.push).toHaveBeenCalledWith("/together?tab=mail");
  window.addEventListener("click", stay);
  fireEvent.click(screen.getByText("away"));
  window.removeEventListener("click", stay);
  expect(h.push).toHaveBeenCalledTimes(1);
});
