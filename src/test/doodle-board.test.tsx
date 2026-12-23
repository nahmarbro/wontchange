import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ board: { version: 3, photo: "https://x/3.jpg" as string | null, by: null }, save: vi.fn(), works: true }));
vi.mock("@/lib/together.functions", () => ({ readTogether: async () => ({ json: JSON.stringify(h.board) }), saveTogether: h.save, doTogether: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({ upload: async () => ({ error: null }) }) } } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { DoodleBoard } from "@/components/DoodleBoard";

beforeEach(() => {
  h.board = { version: 3, photo: "https://x/3.jpg", by: null }; h.save.mockReset().mockResolvedValue({ ok: true }); h.works = true;
  vi.stubGlobal("Image", class { onload?: () => void; onerror?: () => void; set src(_v: string) { setTimeout(() => (h.works ? this.onload?.() : this.onerror?.()), 5); } });
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"])); };
  HTMLCanvasElement.prototype.setPointerCapture = () => undefined;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DoodleBoard chatId="33333333-3333-4333-8333-333333333333" userId="11111111-1111-4111-8111-111111111111" canClear={false} pill="" /></QueryClientProvider>);
const draw = async () => fireEvent.pointerDown(await screen.findByLabelText("Drawing board"), { pointerId: 1 });

it("won't save over the board while its picture hasn't loaded", async () => {
  h.works = false;
  show();
  await draw();
  await new Promise((r) => setTimeout(r, 40));
  expect(screen.getByText("Save to board")).toBeDisabled();
});

it("puts your lines on top of the newer board when somebody else saved first", async () => {
  h.save.mockImplementationOnce(async () => { h.board = { version: 4, photo: "https://x/4.jpg", by: null }; throw new Error("Someone else just drew here."); });
  show();
  await draw();
  await waitFor(() => expect(screen.getByText("Save to board")).toBeEnabled());
  fireEvent.click(screen.getByText("Save to board"));
  await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
  expect(h.save.mock.calls.map((c) => c[0].data.base)).toEqual([3, 4]);
});
