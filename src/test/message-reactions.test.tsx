import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MessagesPanel } from "@/components/wontchange-v6-social";
import type { Client } from "@/components/wontchange-all-in-one";

const ME = "me-1";
const OTHER = "other-2";
const CHAT = "chat-1";
const msgs = [
  { id: "m1", sender_id: OTHER, body: "hello there", voice_path: null, created_at: "2026-12-07T10:00:00Z" },
  { id: "m2", sender_id: ME, body: "hi back", voice_path: null, created_at: "2026-12-07T10:01:00Z" },
];

function fake(opts: { reactions?: unknown[]; replies?: unknown[]; reactError?: string; reactionsTableError?: boolean } = {}) {
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
    if (name === "wc6_inbox")
      return { data: [{ id: CHAT, kind: "direct", title: "", preview: "", last_at: msgs[1].created_at, unread: 0, folder: "primary", pinned: false, member_ids: [ME, OTHER] }], error: null };
    if (name === "wc61_invites") return { data: [], error: null };
    if (name === "wc3_send") return { data: "new-msg", error: null };
    if (name === "wc65_react" && opts.reactError) return { data: null, error: { message: opts.reactError } };
    return { data: null, error: null, args };
  });
  const table = (name: string) => {
    const result =
      name === "wc3_messages" ? { data: [...msgs].reverse(), error: null }
      : name === "wc65_message_reactions" ? (opts.reactionsTableError ? { data: null, error: { message: "nope" } } : { data: opts.reactions ?? [], error: null })
      : name === "wc65_message_replies" ? { data: opts.replies ?? [], error: null }
      : name === "profiles" ? { data: [{ id: ME, username: "me", avatar_url: null }, { id: OTHER, username: "sam", avatar_url: null }], error: null }
      : { data: [], error: null };
    const b: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order", "limit", "lt", "in"]) b[k] = () => b;
    b.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
    return b;
  };
  const client = { from: table, rpc, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) } } as unknown as Client;
  return { client, rpc };
}

class Boundary extends React.Component<{ children: React.ReactNode }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: Error) { return { err: `${e.message}\n${(e.stack ?? "").split("\n").slice(0, 4).join("\n")}` }; }
  render() { return this.state.err ? <pre>RENDER CRASH: {this.state.err}</pre> : this.props.children; }
}

const open = async (f: ReturnType<typeof fake>) => {
  render(<Boundary><MessagesPanel client={f.client} currentUserId={ME} initialChatId={CHAT} /></Boundary>);
  await screen.findAllByText("hello there");
  await act(async () => {});
};

describe("message reactions and replies", () => {
  Element.prototype.scrollIntoView = vi.fn();
  it("shows existing reactions with counts and marks the viewer's own", async () => {
    await open(fake({ reactions: [
      { message_id: "m1", user_id: ME, emoji: "❤️" },
      { message_id: "m1", user_id: OTHER, emoji: "❤️" },
      { message_id: "m2", user_id: OTHER, emoji: "🔥" },
    ] }));
    expect(screen.getByLabelText("❤️ 2")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("🔥 1")).toHaveAttribute("aria-pressed", "false");
  });

  it("adds a reaction through the checked function and updates the count", async () => {
    const f = fake();
    await open(f);
    fireEvent.click(screen.getAllByLabelText("React to message")[0]);
    fireEvent.click(screen.getByLabelText("React 👍"));
    await waitFor(() => expect(f.rpc).toHaveBeenCalledWith("wc65_react", { p_message: "m1", p_emoji: "👍", p_on: true }));
    expect(await screen.findByLabelText("👍 1")).toHaveAttribute("aria-pressed", "true");
  });

  it("tapping your own reaction removes it", async () => {
    const f = fake({ reactions: [{ message_id: "m1", user_id: ME, emoji: "😂" }] });
    await open(f);
    fireEvent.click(screen.getByLabelText("😂 1"));
    await waitFor(() => expect(f.rpc).toHaveBeenCalledWith("wc65_react", { p_message: "m1", p_emoji: "😂", p_on: false }));
    await waitFor(() => expect(screen.queryByLabelText("😂 1")).toBeNull());
  });

  it("does not show a reaction that the server refused", async () => {
    const f = fake({ reactError: "Message unavailable" });
    await open(f);
    fireEvent.click(screen.getAllByLabelText("React to message")[0]);
    fireEvent.click(screen.getByLabelText("React 🔥"));
    expect((await screen.findAllByText(/Message unavailable/)).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("🔥 1")).toBeNull();
  });

  it("still shows the messages when reactions cannot be loaded", async () => {
    await open(fake({ reactionsTableError: true }));
    expect(screen.getByText("hi back")).toBeInTheDocument();
  });

  it("renders the quoted message above a reply", async () => {
    await open(fake({ replies: [{ message_id: "m2", reply_to: "m1" }] }));
    const quote = screen.getByLabelText("Replying to");
    expect(quote).toHaveTextContent("@sam");
    expect(quote).toHaveTextContent("hello there");
  });

  it("sends a reply: message first, then links it, then clears the banner", async () => {
    const f = fake();
    await open(f);
    fireEvent.click(screen.getAllByLabelText("Reply to message")[0]);
    expect(screen.getByText(/Replying to @sam/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "agreed" } });
    fireEvent.click(screen.getByLabelText("Send message"));
    await waitFor(() => expect(f.rpc).toHaveBeenCalledWith("wc65_set_reply", { p_message: "new-msg", p_reply_to: "m1" }));
    const order = f.rpc.mock.calls.map((c) => c[0]);
    expect(order.indexOf("wc3_send")).toBeLessThan(order.indexOf("wc65_set_reply"));
    await waitFor(() => expect(screen.queryByText(/Replying to @sam/)).toBeNull());
  });

  it("cancelling a reply sends a normal message", async () => {
    const f = fake();
    await open(f);
    fireEvent.click(screen.getAllByLabelText("Reply to message")[0]);
    fireEvent.click(screen.getByLabelText("Cancel reply"));
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "plain" } });
    fireEvent.click(screen.getByLabelText("Send message"));
    await waitFor(() => expect(f.rpc).toHaveBeenCalledWith("wc3_send", expect.objectContaining({ p_body: "plain" })));
    expect(f.rpc.mock.calls.some((c) => c[0] === "wc65_set_reply")).toBe(false);
  });
});
