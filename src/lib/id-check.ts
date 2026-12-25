/** Where a typed birth date isn't enough, so members show an ID once. Two-letter codes. Laws change: have a lawyer check this list. */
export const ID_STATES: Record<string, string> = { GA: "Georgia", MS: "Mississippi", TN: "Tennessee" };
export const TRIES_A_DAY = 3;

/** "off" means no ID is needed here. "why" is a short reason the last try didn't work. */
export type IdState = { step: "off" | "ask" | "checking" | "passed" | "under"; place?: string; why?: string };

/** The state a request comes from, worked out by Cloudflare. It's used once and never saved. Null when it can't tell. */
export function stateOf(request: Request): string | null {
  const cf = (request as Request & { cf?: { country?: string; regionCode?: string } }).cf;
  return cf?.country === "US" && /^[A-Z]{2}$/.test(cf.regionCode ?? "") ? cf.regionCode! : null;
}

const WHY: Record<string, string> = {
  document_expired: "That ID is expired. Try one that isn't.",
  document_type_not_supported: "That kind of ID doesn't work. Try a driver's license, state ID or passport.",
  consent_declined: "You said no to the check. You can try again.",
  device_not_supported: "This device has no camera Stripe can use. Try on your phone.",
  selfie_face_mismatch: "The selfie didn't match the ID. Try again in better light.",
};
export const whyNot = (code?: string | null) => (code ? WHY[code] ?? "Stripe couldn't read that ID. Try again in better light." : undefined);

/** Whole years between a birth date and a day. */
export function yearsOld(dob: { day: number; month: number; year: number }, today = new Date()) {
  const month = today.getUTCMonth() + 1, had = month > dob.month || (month === dob.month && today.getUTCDate() >= dob.day);
  return today.getUTCFullYear() - dob.year - (had ? 0 : 1);
}
