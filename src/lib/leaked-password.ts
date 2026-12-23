/** Shown when a password is on the list. It isn't about their account here. */
export const LEAKED = "That password has shown up in a leak from another site, so it's easy to guess. Pick a different one.";

/**
 * Has this password ever leaked, on any site? Asks Have I Been Pwned without giving the password away:
 * only the first 5 letters of its scrambled form are sent, and the answer is worked out here.
 * If the list can't be reached the answer is no, so a problem there never stops anyone from joining.
 */
export async function hasLeaked(password: string, get: typeof fetch = fetch): Promise<boolean> {
  try {
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password)))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const reply = await get(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { headers: { "Add-Padding": "true" }, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(4000) });
    if (!reply.ok) return false;
    // Lines with a count of 0 are only there as filler.
    return (await reply.text()).split("\n").some((line) => { const [rest, count] = line.trim().split(":"); return rest === hash.slice(5) && Number(count) > 0; });
  } catch { return false; }
}
