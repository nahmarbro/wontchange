import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { LibrarySongPicker, type LibraryTrack } from "@/components/LibrarySongPicker";
import { Composer } from "@/components/Composer";

const mocks = vi.hoisted(() => ({ createPost: vi.fn(), tracks: [] as unknown[], error: false, searched: [] as string[] }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/posts.functions", () => ({ createPost: mocks.createPost, CAROUSEL_PHOTO_LIMIT: 8 * 1024 * 1024 }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: { from: () => ({ upload: vi.fn().mockResolvedValue({ error: null }) }) },
    from: () => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "order", "limit"]) b[k] = () => b;
      b.ilike = (_c: string, v: string) => { mocks.searched.push(v); return b; };
      b.then = (res: (v: unknown) => unknown) => Promise.resolve(mocks.error ? { data: null, error: { message: "x" } } : { data: mocks.tracks, error: null }).then(res);
      return b;
    },
  },
}));

const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => {
  mocks.createPost.mockReset().mockResolvedValue({ ok: true, message: "Posted!" });
  mocks.tracks = [{ id: "t1", title: "Nights", artist: "Frank" }, { id: "t2", title: "Pink", artist: "" }];
  mocks.error = false;
  mocks.searched = [];
  globalThis.URL.createObjectURL = vi.fn(() => "blob:x");
  globalThis.URL.revokeObjectURL = vi.fn();
});

it("loads songs only after the library is opened, then lets you choose and remove one", async () => {
  const onChange = vi.fn();
  const view = wrap(<LibrarySongPicker value={null} onChange={onChange} />);
  expect(screen.queryByLabelText("Search the music library")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Pick a song from the music library" }));
  fireEvent.click(await screen.findByRole("button", { name: "Nights — Frank" }));
  expect(onChange).toHaveBeenCalledWith({ id: "t1", title: "Nights", artist: "Frank" });
  view.unmount();
  const chosen: LibraryTrack = { id: "t1", title: "Nights", artist: "Frank" };
  const onClear = vi.fn();
  wrap(<LibrarySongPicker value={chosen} onChange={onClear} />);
  expect(screen.getByText(/Nights — Frank/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove song" }));
  expect(onClear).toHaveBeenCalledWith(null);
});

it("searches by title and shows a friendly error if the library can't load", async () => {
  wrap(<LibrarySongPicker value={null} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Pick a song from the music library" }));
  await screen.findByRole("button", { name: "Pink" });
  fireEvent.change(screen.getByLabelText("Search the music library"), { target: { value: "ni%ghts" } });
  await waitFor(() => expect(mocks.searched).toContain("%nights%"));
  mocks.error = true;
  fireEvent.change(screen.getByLabelText("Search the music library"), { target: { value: "zzz" } });
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the music library.");
});

it("posts with the chosen library song", async () => {
  wrap(<Composer userId="u1" />);
  fireEvent.change(screen.getByLabelText("Caption"), { target: { value: "new fit" } });
  fireEvent.click(screen.getByRole("button", { name: "Pick a song from the music library" }));
  fireEvent.click(await screen.findByRole("button", { name: "Nights — Frank" }));
  fireEvent.click(screen.getByRole("button", { name: "POST" }));
  await waitFor(() => expect(mocks.createPost).toHaveBeenCalled());
  expect(mocks.createPost.mock.calls[0][0].data).toMatchObject({ kind: "post", caption: "new fit", trackId: "t1", musicPath: null });
});

it("works for stories too, and sends no song when none is chosen", async () => {
  wrap(<Composer userId="u1" />);
  fireEvent.click(screen.getByRole("tab", { name: /STORY/ }));
  expect(screen.getByRole("button", { name: "Pick a song from the music library" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Caption"), { target: { value: "story time" } });
  fireEvent.click(screen.getByRole("button", { name: "SHARE STORY" }));
  await waitFor(() => expect(mocks.createPost).toHaveBeenCalled());
  const sent = mocks.createPost.mock.calls[0][0].data;
  expect(sent.kind).toBe("story");
  expect("trackId" in sent).toBe(false);
});

it("can post with only a SoundCloud or Spotify link, and refuses a bad one", async () => {
  wrap(<Composer userId="u1" />);
  const post = screen.getByRole("button", { name: "POST" }) as HTMLButtonElement;
  expect(post.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Link a SoundCloud or Spotify song" }));
  const input = screen.getByLabelText("SoundCloud or Spotify link");
  fireEvent.change(input, { target: { value: "https://example.com/a/b" } });
  expect(post.disabled).toBe(true);
  fireEvent.change(input, { target: { value: "https://on.soundcloud.com/F4jFqlL1aGM89b91PF" } });
  expect(post.disabled).toBe(false);
  fireEvent.click(post);
  await waitFor(() => expect(mocks.createPost).toHaveBeenCalled());
  expect(mocks.createPost.mock.calls[0][0].data).toMatchObject({ kind: "post", musicLink: "https://on.soundcloud.com/F4jFqlL1aGM89b91PF", musicPath: null });
  expect("trackId" in mocks.createPost.mock.calls[0][0].data).toBe(false);
});
