import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to, params: _params, ...rest }: { children?: ReactNode; to: string; params?: unknown } & Record<string, unknown>) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock("@/lib/posts", () => ({
  feedQuery: (filter: { tag?: string }) => ({ queryKey: ["feed", filter.tag ?? ""], queryFn: async () => (filter.tag ? [] : [{ id: "p1", media_type: "text" }]) }),
  trendingQuery: () => ({ queryKey: ["trending"], queryFn: async () => [{ tag: "cats", count: 3 }] }),
}));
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
  expect(screen.getByTestId("explore-blur-backdrop")).toHaveClass("bg-black/90", "backdrop-blur-xl");
  expect(screen.getByLabelText("Search hashtags or people")).toHaveClass("rounded-full", "text-white");
  expect(screen.getByRole("button", { name: "SEARCH" })).toHaveClass("rounded-full");
  expect(await screen.findByRole("link", { name: /#cats/ })).toHaveClass("rounded-full");
  expect(await screen.findByText("post p1")).toBeVisible();
});

it("keeps hashtag and people search working", async () => {
  show();
  const box = screen.getByLabelText("Search hashtags or people");
  fireEvent.change(box, { target: { value: "#Cats" } });
  fireEvent.click(screen.getByRole("button", { name: "SEARCH" }));
  expect(await screen.findByRole("heading", { name: "#cats" })).toBeVisible();
  expect(await screen.findByText("No posts found.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "CLEAR SEARCH" }));
  expect(await screen.findByText("post p1")).toBeVisible();
  fireEvent.change(box, { target: { value: "@ann" } });
  const person = await screen.findByRole("link", { name: /Ann/ });
  expect(person).toHaveAttribute("href", "/u/$username");
  expect(person).toHaveClass("rounded-full");
});
