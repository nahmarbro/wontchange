import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { ConversationBackground, ConversationTools } from "@/components/ConversationTools";

const mocks = vi.hoisted(() => ({
  getChatBackground: vi.fn(),
  setChatBackground: vi.fn(),
  clearChatBackground: vi.fn(),
  upload: vi.fn(),
  from: vi.fn(),
  getGroupAccess: vi.fn(),
  setGroupPicture: vi.fn(),
  clearGroupPicture: vi.fn(),
  setGroupModerator: vi.fn(),
  setGroupPermissions: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/group-pictures.functions", () => ({
  getGroupAccess: mocks.getGroupAccess,
  setGroupPicture: mocks.setGroupPicture,
  clearGroupPicture: mocks.clearGroupPicture,
  setGroupModerator: mocks.setGroupModerator,
  setGroupPermissions: mocks.setGroupPermissions,
}));
vi.mock("@/lib/stickers.functions", () => ({ getStickers: vi.fn(async () => []), addSticker: vi.fn(), removeSticker: vi.fn() }));
vi.mock("@/lib/group-polls.functions", () => ({ createPoll: vi.fn() }));
vi.mock("@/lib/group-events.functions", () => ({ createEvent: vi.fn() }));
vi.mock("@/lib/chat-backgrounds.functions", () => ({
  getChatBackground: mocks.getChatBackground,
  setChatBackground: mocks.setChatBackground,
  clearChatBackground: mocks.clearChatBackground,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: mocks.from }, rpc: mocks.rpc } }));
vi.mock("@/components/InboxNotes", () => ({ InboxNotes: ({ userId }: { userId: string }) => <p>Notes for {userId}</p> }));

const chatId = "44444444-4444-4444-4444-444444444444";
type Queries = Pick<typeof screen, "getByRole" | "queryByRole">;
/** The chat tools live behind one "Chat settings" button; open it (once), then pick a section. */
function openTab(q: Queries, name: "Background" | "Group" | "Polls") {
  const toggle = q.getByRole("button", { name: "Chat settings" });
  if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
  fireEvent.click(q.getByRole("button", { name }));
}
function openSettings(q: Queries) {
  const toggle = q.getByRole("button", { name: "Chat settings" });
  if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
}

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getChatBackground.mockResolvedValue({ url: null });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.from.mockImplementation(() => ({ upload: mocks.upload }));
  mocks.setGroupPicture.mockResolvedValue({ ok: true });
  mocks.clearGroupPicture.mockResolvedValue({ ok: true });
  mocks.setGroupModerator.mockResolvedValue({ ok: true });
  mocks.setGroupPermissions.mockResolvedValue({ ok: true });
  mocks.setChatBackground.mockResolvedValue({ ok: true });
  mocks.clearChatBackground.mockResolvedValue({ ok: true });
});

it("draws a decorative background only when this user has saved one", async () => {
  mocks.getChatBackground.mockResolvedValue({ url: "https://example.test/signed.gif" });
  const { container } = wrap(<ConversationBackground chatId={chatId} />);
  const layer = await screen.findByTestId("chat-background");
  expect(layer).toHaveAttribute("aria-hidden", "true");
  expect(container.querySelector("img")).toHaveAttribute("src", "https://example.test/signed.gif");
  expect(mocks.getChatBackground).toHaveBeenCalledWith({ data: { chatId } });
});

it("renders nothing when there is no background or it cannot be loaded", async () => {
  const none = wrap(<ConversationBackground chatId={chatId} />);
  await waitFor(() => expect(mocks.getChatBackground).toHaveBeenCalled());
  expect(none.queryByTestId("chat-background")).toBeNull();
  none.unmount();
  mocks.getChatBackground.mockRejectedValue(new Error("table missing"));
  const failed = wrap(<ConversationBackground chatId={chatId} />);
  await waitFor(() => expect(mocks.getChatBackground).toHaveBeenCalledTimes(2));
  expect(failed.queryByTestId("chat-background")).toBeNull();
});

it("does not show Notes inside a conversation", () => {
  wrap(<ConversationTools chatId={chatId} userId="user-1" />);
  expect(screen.queryByRole("button", { name: "Notes" })).toBeNull();
  expect(screen.queryByText("Notes for user-1")).toBeNull();
  openSettings(screen);
  expect(screen.getByRole("button", { name: "Background" })).toBeInTheDocument();
});

it("uploads into the user's folder then asks the server to review and save it", async () => {
  wrap(<ConversationTools chatId={chatId} userId="user-1" />);
  openTab(screen, "Background");
  const file = new File([new Uint8Array(12)], "party.gif", { type: "image/gif" });
  fireEvent.change(screen.getByLabelText("Choose chat background"), { target: { files: [file] } });
  expect(await screen.findByRole("status")).toHaveTextContent("Everyone in this chat can see it");
  const path = mocks.upload.mock.calls[0]![0] as string;
  expect(path).toMatch(/^user-1\/[0-9a-f-]{36}\.gif$/);
  expect(mocks.upload.mock.calls[0]![2]).toEqual({ contentType: "image/gif" });
  expect(mocks.setChatBackground).toHaveBeenCalledWith({ data: { chatId, photoPath: path } });
});

it("rejects unsupported files before uploading anything", async () => {
  wrap(<ConversationTools chatId={chatId} userId="user-1" />);
  openTab(screen, "Background");
  const file = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
  fireEvent.change(screen.getByLabelText("Choose chat background"), { target: { files: [file] } });
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a JPG, PNG or GIF.");
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.setChatBackground).not.toHaveBeenCalled();
});

it("shows the safety-review refusal and offers reset only when a background exists", async () => {
  mocks.getChatBackground.mockResolvedValue({ url: "https://example.test/signed.png" });
  mocks.setChatBackground.mockRejectedValue(new Error("Safety review could not be completed."));
  wrap(<ConversationTools chatId={chatId} userId="user-1" />);
  openTab(screen, "Background");
  const reset = await screen.findByRole("button", { name: "Reset background" });
  fireEvent.change(screen.getByLabelText("Choose chat background"), { target: { files: [new File([new Uint8Array(12)], "a.png", { type: "image/png" })] } });
  expect(await screen.findByRole("alert")).toHaveTextContent("Safety review could not be completed.");
  fireEvent.click(reset);
  await waitFor(() => expect(mocks.clearChatBackground).toHaveBeenCalledWith({ data: { chatId } }));
});

const ownerAccess = {
  role: "owner", membersCanChangePicture: true, canChangePicture: true, canManageRoles: true,
  members: [{ id: "user-1", username: "me", role: "owner" }, { id: "u2", username: "sam", role: "member" }, { id: "u3", username: "kai", role: "moderator" }],
};

it("shows group controls only in group chats", () => {
  const direct = wrap(<ConversationTools chatId={chatId} userId="user-1" kind="direct" />);
  openSettings(direct);
  expect(direct.queryByRole("button", { name: "Group" })).toBeNull();
  expect(direct.queryByRole("button", { name: "Polls" })).toBeNull();
  direct.unmount();
  wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  openSettings(screen);
  expect(screen.getByRole("button", { name: "Group" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Polls" })).toBeVisible();
});

it("keeps everything behind one Chat settings button and switches sections inside it", () => {
  wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  const toggle = screen.getByRole("button", { name: "Chat settings" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("button", { name: "Background" })).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Background" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Polls" }));
  expect(screen.getByRole("button", { name: "Polls" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Background" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "New poll" })).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.queryByRole("button", { name: "Polls" })).toBeNull();
});

it("lets the creator change the picture, set the member permission and manage moderators", async () => {
  mocks.getGroupAccess.mockResolvedValue(ownerAccess);
  wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  openTab(screen, "Group");
  fireEvent.click(await screen.findByRole("button", { name: "Make @sam a moderator" }));
  await waitFor(() => expect(mocks.setGroupModerator).toHaveBeenCalledWith({ data: { chatId, userId: "u2", moderator: true } }));
  fireEvent.click(screen.getByRole("button", { name: "Remove moderator @kai" }));
  await waitFor(() => expect(mocks.setGroupModerator).toHaveBeenCalledWith({ data: { chatId, userId: "u3", moderator: false } }));
  fireEvent.click(screen.getByRole("checkbox", { name: /members can change the group picture/i }));
  await waitFor(() => expect(mocks.setGroupPermissions).toHaveBeenCalledWith({ data: { chatId, membersCanChangePicture: false } }));
  fireEvent.change(screen.getByLabelText("Choose group picture"), { target: { files: [new File([new Uint8Array(12)], "g.gif", { type: "image/gif" })] } });
  await waitFor(() => expect(mocks.setGroupPicture).toHaveBeenCalled());
  expect(mocks.from).toHaveBeenCalledWith("group-pictures");
  expect(mocks.setGroupPicture.mock.calls[0]![0].data.photoPath).toMatch(/^user-1\/[0-9a-f-]{36}\.gif$/);
});

it("hides picture and role controls from members who lack permission", async () => {
  mocks.getGroupAccess.mockResolvedValue({ role: "member", membersCanChangePicture: false, canChangePicture: false, canManageRoles: false, members: [] });
  wrap(<ConversationTools chatId={chatId} userId="user-2" kind="group" />);
  openTab(screen, "Group");
  expect(await screen.findByText(/Only the creator and moderators can change/)).toBeVisible();
  expect(screen.queryByLabelText("Choose group picture")).toBeNull();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("list", { name: "Group members" })).toBeNull();
});

it("shows the server's refusal when a group picture is rejected", async () => {
  mocks.getGroupAccess.mockResolvedValue({ ...ownerAccess, role: "moderator", canManageRoles: false, members: [] });
  mocks.setGroupPicture.mockRejectedValue(new Error("You do not have permission to change this group's picture."));
  wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  openTab(screen, "Group");
  fireEvent.change(await screen.findByLabelText("Choose group picture"), { target: { files: [new File([new Uint8Array(12)], "g.png", { type: "image/png" })] } });
  expect(await screen.findByRole("alert")).toHaveTextContent("do not have permission");
});

it("hides the change controls from people who may not change the background", async () => {
  mocks.getChatBackground.mockResolvedValue({ url: "https://signed.test/bg.gif", canChange: false });
  wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  openTab(screen, "Background");
  expect(await screen.findByText(/Only the group's creator and moderators can change it/)).toBeVisible();
  expect(screen.queryByLabelText("Choose chat background")).toBeNull();
  expect(screen.queryByRole("button", { name: "Reset background" })).toBeNull();
});

const access = (role: "owner" | "moderator" | "member") => ({
  role, membersCanChangePicture: true, canChangePicture: true, canManageRoles: role === "owner", members: [],
});

it("lets the creator and moderators search mutual followers and invite them to the existing group", async () => {
  for (const role of ["owner", "moderator"] as const) {
    mocks.rpc.mockReset();
    mocks.getGroupAccess.mockResolvedValue(access(role));
    mocks.rpc.mockImplementation(async (name: string) =>
      name === "wc61_search_people" ? { data: [{ id: "friend-1", username: "sam" }], error: null } : { data: 1, error: null });
    const view = wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
    openTab(view, "Group");
    fireEvent.change(await view.findByLabelText("Search mutual followers to add"), { target: { value: "sa" } });
    fireEvent.click(view.getByRole("button", { name: "Search" }));
    fireEvent.click(await view.findByRole("button", { name: "Invite @sam" }));
    expect(await view.findByText(/Invitation sent to @sam/)).toBeVisible();
    expect(mocks.rpc).toHaveBeenCalledWith("wc61_search_people", { p_query: "sa", p_group: true });
    expect(mocks.rpc).toHaveBeenCalledWith("wc65_invite_to_group", { p_chat: chatId, p_users: ["friend-1"] });
    view.unmount();
  }
});

it("does not offer adding people to ordinary members, and shows the server's refusal", async () => {
  mocks.getGroupAccess.mockResolvedValue(access("member"));
  const plain = wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  openTab(plain, "Group");
  await plain.findByText(/Your role: member/);
  expect(plain.queryByLabelText("Search mutual followers to add")).toBeNull();
  plain.unmount();
  mocks.rpc.mockReset();
  mocks.getGroupAccess.mockResolvedValue(access("owner"));
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "wc61_search_people" ? { data: [{ id: "friend-2", username: "kai" }], error: null } : { data: null, error: { message: "Group is full" } });
  const owner = wrap(<ConversationTools chatId={chatId} userId="user-1" kind="group" />);
  openTab(owner, "Group");
  fireEvent.click(await owner.findByRole("button", { name: "Search" }));
  fireEvent.click(await owner.findByRole("button", { name: "Invite @kai" }));
  expect(await owner.findByRole("alert")).toHaveTextContent("Group is full");
});
