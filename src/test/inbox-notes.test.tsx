import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InboxNotes } from "@/components/InboxNotes";

const { useQuery } = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery,
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ mutate: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/lib/profiles", () => ({ profileByIdQuery: () => ({ queryKey: ["profile-id"] }) }));
vi.mock("@/lib/notes.functions", () => ({
  getOwnInboxNote: vi.fn(),
  getContactInboxNotes: vi.fn(),
  publishInboxNote: vi.fn(),
  deleteOwnInboxNote: vi.fn(),
}));

it("edits the existing audience, inserts an emoji, and clears an expired shared note", async () => {
  vi.useFakeTimers();
  useQuery.mockImplementation(({ queryKey }) => queryKey[0] === "profile-id"
    ? { data: { music_status: "approved", music_path: "owner/song.m4a", music_title: "Late Night" } }
    : queryKey[0] === "inbox-note"
    ? { data: { body: "My existing note", audience: "contacts", expires_at: new Date(Date.now() + 60_000).toISOString() } }
    : { data: [{ user_id: "friend", username: "friend", body: "Shared note", expires_at: new Date(start + 1000).toISOString() }] });
  const start = Date.now();
  try {
    render(<InboxNotes userId="owner" />);
    expect(screen.getByText("Shared note")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Edit note" }));
    expect(screen.getByRole("combobox", { name: "Audience" })).toHaveValue("contacts");
    expect(screen.getByRole("checkbox", { name: /add profile song/i })).not.toBeChecked();
    const text = screen.getByRole("textbox", { name: /your note/i }) as HTMLTextAreaElement;
    text.setSelectionRange(0, 0);
    fireEvent.click(screen.getByRole("button", { name: "Add Sparkles" }));
    expect(text).toHaveValue("✨My existing note");
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(screen.queryByText("Shared note")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
