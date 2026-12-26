import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { afterIntro, INTRO, introReady } from "@/lib/intro";
import show from "@/lib/intro-show.js?raw";
import opening from "../../ios/App/OpeningView.swift?raw";

type Win = Window & { wcIntro?: unknown; wcLeaving?: number };
const box = () => document.getElementById("wc-intro")!;
const open = (path: string) => {
  history.replaceState(null, "", path);
  document.body.innerHTML = `<div id="wc-intro" hidden>${INTRO}</div>`;
  new Function(show)();
};
beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); });
afterEach(() => { vi.runOnlyPendingTimers(); vi.useRealTimers(); delete (window as Win).wcIntro; delete (window as Win).wcLeaving; document.body.innerHTML = ""; history.replaceState(null, "", "/"); });

it("plays once per visit, on the pages the app opens on", () => {
  open("/");
  expect(box().hidden).toBe(false);
  expect(box().querySelectorAll("h1 span")).toHaveLength(10);
  open("/");
  expect(box().hidden).toBe(true);
  sessionStorage.clear(); open("/auth");
  expect(box().hidden).toBe(false);
});
it("stays out of the way of shared links, email links and people being sent to another page", () => {
  for (const path of ["/u/mar", "/join/abc", "/privacy", "/auth?code=abc", "/#access_token=abc"]) { open(path); expect(box().hidden).toBe(true); }
  (window as Win).wcLeaving = 1; open("/");
  expect(box().hidden).toBe(true);
  expect(sessionStorage.getItem("wc-intro")).toBeNull();
});
it("lets a tap skip it, but not before the page is ready", () => {
  open("/");
  box().dispatchEvent(new MouseEvent("pointerdown", { clientX: -500, clientY: -500 }));
  vi.advanceTimersByTime(600);
  expect(box().hidden).toBe(false);
  introReady();
  vi.advanceTimersByTime(500);
  expect(box().hidden).toBe(true);
});
it("never keeps anybody out if the app doesn't say it's ready", () => {
  open("/");
  vi.advanceTimersByTime(12_500);
  expect(box().hidden).toBe(true);
});
it("holds other opening screens until it's done", () => {
  const hello = vi.fn(), gone = vi.fn();
  afterIntro(hello);
  expect(hello).toHaveBeenCalledTimes(1);
  open("/");
  afterIntro(hello); afterIntro(gone)();
  expect(hello).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(12_500);
  expect(hello).toHaveBeenCalledTimes(2);
  expect(gone).not.toHaveBeenCalled();
});
it("leaves the intro to the iPhone app, which plays its own copy", async () => {
  let over = () => {};
  const postMessage = vi.fn(() => new Promise<null>((done) => { over = () => done(null); }));
  (window as any).webkit = { messageHandlers: { wontchange: { postMessage } } };
  const agent = vi.spyOn(navigator, "userAgent", "get");
  try {
    agent.mockReturnValue("iPhone WontchangeApp/2"); open("/");
    expect(box().hidden).toBe(false);
    sessionStorage.clear();
    agent.mockReturnValue("iPhone WontchangeApp/3"); open("/");
    expect(box().hidden).toBe(true);
    const hello = vi.fn();
    afterIntro(hello); introReady(); introReady();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({ act: "opened" });
    expect(hello).not.toHaveBeenCalled();
    over(); await vi.advanceTimersByTimeAsync(0);
    expect(hello).toHaveBeenCalledTimes(1);
  } finally { agent.mockRestore(); delete (window as any).webkit; }
});
it("can sit inside a page", () => { expect(show).not.toMatch(/<\/script/i); });
it("says the same thing in the app as on the site", () => {
  const line = /<p>(.+?)<\/p>/.exec(INTRO)![1];
  expect(opening).toContain(`<p>${line}</p>`);
});
