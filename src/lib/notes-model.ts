import { z } from "zod";

export const NOTE_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const NOTE_MAX_LENGTH = 120;
export const noteAudience = z.enum(["self", "contacts"]);
export const noteDraft = z.object({
  text: z.string().trim().min(1).max(NOTE_MAX_LENGTH),
  audience: noteAudience,
  includeMusic: z.boolean().optional(),
  trackId: z.string().uuid().optional(),
  musicLink: z.string().max(300).optional(),
  photoPath: z.string().max(80).optional(),
  keepPhoto: z.boolean().optional(),
});
export type NoteDraft = z.infer<typeof noteDraft>;
export function noteExpiry(now = Date.now()) {
  return new Date(now + NOTE_LIFETIME_MS).toISOString();
}
export function isNoteActive(expiresAt: string, now = Date.now()) {
  const expires = Date.parse(expiresAt);
  return Number.isFinite(expires) && expires > now;
}
