import { describe, expect, it } from "vitest";
import { noteDraft, noteExpiry, isNoteActive, NOTE_LIFETIME_MS } from "../lib/notes-model";

describe("inbox note validation", () => {
  it("accepts text and emoji and trims whitespace", () => {
    expect(noteDraft.parse({text:" hello ✨ ", audience:"contacts"}).text).toBe("hello ✨");
  });
  it("rejects empty, oversized and unsupported audience values", () => {
    expect(noteDraft.safeParse({text:" ", audience:"self"}).success).toBe(false);
    expect(noteDraft.safeParse({text:"a".repeat(121), audience:"self"}).success).toBe(false);
    expect(noteDraft.safeParse({text:"hello", audience:"everyone"}).success).toBe(false);
  });
  it("expires exactly 24 hours after creation", () => {
    const now = Date.UTC(2026, 11, 6);
    const expiry = noteExpiry(now);
    expect(Date.parse(expiry)).toBe(now + NOTE_LIFETIME_MS);
    expect(isNoteActive(expiry, now + NOTE_LIFETIME_MS - 1)).toBe(true);
    expect(isNoteActive(expiry, now + NOTE_LIFETIME_MS)).toBe(false);
    expect(isNoteActive("invalid", now)).toBe(false);
  });
});
