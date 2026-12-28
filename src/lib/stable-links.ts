import { replaceEqualDeep } from "@tanstack/react-query";

const signed = (text: string) => text.includes("/object/sign/") || text.startsWith("/api/video/");
/** When a signed link stops working, in milliseconds. 0 when it can't be told. */
function endsAt(url: string) {
  try {
    const asked = new URL(url, "https://here.invalid").searchParams;
    if (url.startsWith("/api/video/")) return Number(asked.get("e")) * 1000 || 0;
    const body = asked.get("token")?.split(".")[1];
    return body ? Number(JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/"))).exp) * 1000 || 0 : 0;
  } catch { return 0; }
}
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
function eachLink(value: unknown, see: (url: string) => void) {
  if (typeof value === "string") { if (signed(value)) see(value); }
  else if (Array.isArray(value)) value.forEach((v) => eachLink(v, see));
  else if (plain(value)) Object.values(value).forEach((v) => eachLink(v, see));
}
function swap(value: unknown, known: Map<string, string>): unknown {
  if (typeof value === "string") return signed(value) ? (known.get(value.split("?")[0]!) ?? value) : value;
  if (Array.isArray(value)) return value.map((v) => swap(v, known));
  return plain(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, known)])) : value;
}

/**
 * Every refresh signs new links for the same pictures, and a new link makes the phone download the picture again.
 * This keeps the link already on screen for as long as it has 10 minutes left.
 */
export function keepLinks(old: unknown, next: unknown): unknown {
  const known = new Map<string, string>(), soon = Date.now() + 10 * 60_000;
  eachLink(old, (url) => { if (endsAt(url) > soon) known.set(url.split("?")[0]!, url); });
  return replaceEqualDeep(old, known.size ? swap(next, known) : next);
}
