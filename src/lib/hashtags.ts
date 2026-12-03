/** Pulls unique #hashtags out of a caption: lowercase, letters/numbers/_ only, max 10. */
export function extractHashtags(text: string): string[] {
  const found = text.match(/#[\p{L}\p{N}_]{1,40}/gu) ?? [];
  return [...new Set(found.map((t) => t.slice(1).toLowerCase()))].slice(0, 10);
}

/** Splits a caption into plain text and hashtag pieces for rendering links. */
export function splitHashtags(text: string): { text: string; tag?: string }[] {
  const parts: { text: string; tag?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(/#[\p{L}\p{N}_]{1,40}/gu)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: text.slice(last, i) });
    parts.push({ text: m[0], tag: m[0].slice(1).toLowerCase() });
    last = i + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
