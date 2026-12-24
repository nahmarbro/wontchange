import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("@/components/PostCard", () => ({ PostCard: ({ post, masonry, onProfile }: { post: { id: string }; masonry?: boolean; onProfile?: boolean }) => <article>{`${post.id} ${masonry ? "whole" : "cropped"} ${onProfile ? "no name" : "name"}`}</article> }));
vi.mock("@/components/StoriesBar", () => ({ StoryDialog: () => <p>story playing</p> }));
vi.mock("@/lib/avatar-transparency", () => ({ detectAvatarCutout: async () => false }));
import { ProfileActions, ProfilePicture, ProfilePosts, ProfileTabs, type PostsView, type ProfileTab } from "@/components/ProfileParts";
import type { FeedPost } from "@/lib/posts.server";

const post = (id: string) => ({ id, caption: `fit ${id}`, media_url: `https://x.test/${id}.jpg`, media_type: "image" }) as FeedPost;

function Posts() {
  const [tab, setTab] = useState<ProfileTab>("posts"), [view, setView] = useState<PostsView>("full");
  return <><ProfileTabs tab={tab} onTab={setTab} posts={2} guestbook view={view} onView={setView} /><ProfilePosts posts={[post("a"), post("b")]} view={view} list={false} backdrop={false} theme={{}} /></>;
}
it("shows whole photos first, and tiles that open one post at a time", () => {
  render(<Posts />);
  expect(screen.getByText("a whole no name")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Show small tiles"));
  expect(screen.queryByText("a whole no name")).toBeNull();
  fireEvent.click(screen.getByLabelText("Open post: fit a"));
  expect(screen.getByText("a whole no name")).toBeInTheDocument();
  expect(screen.getByLabelText("Previous post")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Next post"));
  expect(screen.getByText("b whole no name")).toBeInTheDocument();
  expect(screen.getByLabelText("Next post")).toBeDisabled();
});
it("moves between tabs", () => {
  render(<Posts />);
  fireEvent.click(screen.getByRole("tab", { name: "Guestbook" }));
  expect(screen.getByRole("tab", { name: "Guestbook" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByLabelText("Show small tiles")).toBeNull();
});
it("plays a story from the picture, or opens the picture when there isn't one", () => {
  const { unmount } = render(<ProfilePicture src="https://x.test/me.jpg" name="Mar" stories={[post("s")]} />);
  fireEvent.click(screen.getByLabelText("Watch Mar's story"));
  expect(screen.getByText("story playing")).toBeInTheDocument();
  unmount();
  render(<ProfilePicture src="https://x.test/me.jpg" name="Mar" stories={[]} />);
  fireEvent.click(screen.getByLabelText("See Mar's picture up close"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
it("keeps blocking and reporting behind More", () => {
  render(<ProfileActions username="mar" name="Mar" main={<i>follow</i>} moreLabel="More" more={<p>Report profile</p>} />);
  expect(screen.queryByText("Report profile")).toBeNull();
  fireEvent.click(screen.getByLabelText("More"));
  expect(screen.getByText("Report profile")).toBeInTheDocument();
});
