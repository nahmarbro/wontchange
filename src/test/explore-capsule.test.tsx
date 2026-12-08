import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to, params: _params, ...rest }: { children?: ReactNode; to: string; params?: unknown } & Record<string, unknown>) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock("@/lib/posts", () => {
  const first = [{ id: "p1", media_type: null, media_url: null, caption: "hello", author: { username: "ann" } }, { id: "p2", media_type: "image", media_url: "https://x.test/a.jpg", caption: "", author: { username: "bo" } }];
  const second = [{ id: "p3", media_type: null, media_url: null, caption: "older", author: { username: "cy" } }];
  return {
    exploreFeedQuery: (tag: string) => ({
      queryKey: ["feed", "explore", tag],
      initialPageParam: undefined as string | undefined,
      queryFn: async ({ pageParam }: { pageParam?: string }) => (tag ? [] : pageParam ? second : first),
      getNextPageParam: (page: { id: string }[]) => (page[0]?.id === "p1" ? "cursor" : undefined),
    }),
    trendingQuery: () => ({ queryKey: ["trending"], queryFn: async () => [{ tag: "cats", count: 3 }] }),
  };
});
vi.mock("@/lib/profiles", () => ({
  explorePeopleQuery: (name: string) => ({ queryKey: ["people", name], queryFn: async () => (name ? [{ id: "u1", username: "ann", display_name: "Ann", avatar_url: null }] : []) }),
}));
vi.mock("@/lib/session", () => ({ useUser: () => ({ user: null }) }));
vi.mock("@/components/PostCard", () => ({ PostCard: ({ post }: { post: { id: string } }) => <article>post {post.id}</article> }));
vi.mock("@/components/ProfileBits", () => ({ ProfileAvatar: () => <span /> }));
vi.mock("@/components/ExploreCollections", () => ({ ExploreCollections: () => null, SaveExplorePhoto: () => null }));

import { Route } from "@/routes/explore";

const Explore = (Route as unknown as { options: { component: () => ReactNode } }).options.component;
function show() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Explore /></QueryClientProvider>);
}

it("uses a blurred black backdrop with rounded capsule controls", async () => {
  show();
  expect(screen.getByTestId("explore-blur-backdrop")).toHaveClass("bg-[color:var(--wc-explore-backdrop,rgba(0,0,0,0.9))]", "backdrop-blur-xl");
  expect(screen.getByLabelText("Search hashtags or people")).toHaveClass("rounded-full", "text-white");
  expect(screen.getByRole("button", { name: "SEARCH" })).toHaveClass("rounded-full");
  expect(await screen.findByRole("link", { name: /#cats/ })).toHaveClass("rounded-full");
  expect(screen.getByRole("button", { name: "For you" })).toHaveClass("rounded-full");
});

it("shows posts as a tight three-column mosaic with a big feature tile, and opens a post on tap", async () => {
  show();
  const first = await screen.findByRole("button", { name: "Open post by @ann" });
  const second = await screen.findByRole("button", { name: "Open post by @bo" });
  expect(screen.getByTestId("explore-mosaic")).toHaveClass("grid", "grid-cols-3", "gap-0.5");
  expect(first).toHaveClass("col-span-2", "row-span-2");
  expect(second).toHaveClass("aspect-[3/4]");
  expect(second.querySelector("img")).toHaveAttribute("src", "https://x.test/a.jpg");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(second);
  expect(await screen.findByRole("dialog", { name: "Post" })).toBeVisible();
  expect(screen.getByText("post p2")).toBeVisible();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(first);
  fireEvent.click(screen.getByRole("button", { name: "Close post" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps hashtag and people search working", async () => {
  show();
  const box = screen.getByLabelText("Search hashtags or people");
  fireEvent.change(box, { target: { value: "#Cats" } });
  fireEvent.click(screen.getByRole("button", { name: "SEARCH" }));
  expect(await screen.findByRole("heading", { name: "#cats" })).toBeVisible();
  expect(await screen.findByText("No posts found.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "CLEAR SEARCH" }));
  expect(await screen.findByRole("button", { name: "Open post by @ann" })).toBeVisible();
  fireEvent.change(box, { target: { value: "@ann" } });
  const person = await screen.findByRole("link", { name: /Ann/ });
  expect(person).toHaveAttribute("href", "/u/$username");
  expect(person).toHaveClass("rounded-full");
});

it("keeps loading older posts so every photo can be reached", async () => {
  show();
  await screen.findByRole("button", { name: "Open post by @ann" });
  expect(screen.queryByRole("button", { name: "Open post by @cy" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("button", { name: "Open post by @cy" })).toBeVisible();
  expect(screen.getAllByRole("button", { name: /Open post by/ })).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
});

it("falls back to the caption tile when a picture fails to load", async () => {
  show();
  const tile = await screen.findByRole("button", { name: "Open post by @bo" });
  fireEvent.error(tile.querySelector("img")!);
  expect(tile.querySelector("img")).toBeNull();
});
