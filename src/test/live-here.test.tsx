import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HereNow, JoinedBar, useHere, useJustJoined } from "@/components/LiveHere";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const person = (id: string, invited = false) => ({ id, username: id, avatar_url: null, invited });
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function Live({ api, watching }: { api: Parameters<typeof useHere>[0]; watching: number }) {
  const crowd = useHere(api, watching, true), joined = useJustJoined(crowd.here);
  return <>{joined.person && <JoinedBar person={joined.person} full={false} avatar={null} onGo={() => crowd.bringUp(joined.person!.id)} onClose={joined.dismiss} />}<HereNow here={crowd.here ?? []} full={false} avatar={(p) => p} onGo={crowd.bringUp} /></>;
}

it("offers to bring up whoever just joined, but not people who were already here", async () => {
  let here = [person("ann")];
  const api = { here: vi.fn(async () => here), invite: vi.fn(async () => true) };
  const view = render(<Live api={api} watching={1} />);
  await settle();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getAllByText("Bring up")).toHaveLength(1);
  here = [person("bo"), person("ann")];
  view.rerender(<Live api={api} watching={2} />);
  await settle();
  expect(screen.getByRole("status")).toHaveTextContent("@bo joined");
  fireEvent.click(screen.getAllByRole("button", { name: "Bring @bo up" })[0]!);
  expect(api.invite).toHaveBeenCalledTimes(1);
  expect(api.invite).toHaveBeenCalledWith("bo");
  await settle();
  expect(screen.getAllByRole("button", { name: "Invited @bo" })[0]).toBeDisabled();
  await settle(10_000);
  expect(screen.queryByRole("status")).toBeNull();
});

it("gives the button back when the invite doesn't go through", async () => {
  render(<Live api={{ here: async () => [person("ann")], invite: async () => false }} watching={1} />);
  await settle();
  fireEvent.click(screen.getByText("Bring up"));
  await settle();
  expect(screen.getByRole("button", { name: "Bring @ann up" })).toBeEnabled();
});
