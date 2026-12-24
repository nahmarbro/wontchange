export type AnnouncementPart = { title: string | null; body: string };

const isHeading = (line: string) => line.length <= 60 && /\p{L}/u.test(line) && line === line.toUpperCase();

/** Turns a plain announcement into a title and parts. A line in all capitals starts a new part, so the owner just types. */
export function readAnnouncement(text: string): { title: string | null; parts: AnnouncementPart[] } {
  const blocks = text.replace(/\r/g, "").trim().split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  let title: string | null = null;
  if (blocks.length > 1 && !blocks[0]!.includes("\n") && blocks[0]!.length <= 60) title = blocks.shift()!;
  const parts: AnnouncementPart[] = [];
  for (const block of blocks) {
    const [first = "", ...rest] = block.split("\n");
    const last = parts[parts.length - 1];
    if (isHeading(first)) parts.push({ title: first, body: rest.join("\n").trim() });
    // A heading with an empty line under it still gets its words.
    else if (last?.title && !last.body) last.body = block;
    else parts.push({ title: null, body: block });
  }
  return { title, parts };
}

/** As big as fits without splitting the longest word. In the display font a capital is about 1.35 times as wide as the text is tall, and a small letter 0.9. */
export function headlineSize(title: string, most: number) {
  const widths = title.split(/\s+/).map((w) => [...w].reduce((n, c) => n + (c !== c.toLowerCase() ? 1.35 : 0.9), 0));
  return `min(${(72 / Math.max(6, ...widths)).toFixed(1)}vw, ${most}rem)`;
}

/** Only an announcement about the holidays gets the holiday wrapping. */
export const aboutHolidays = (text: string) => /christmas|xmas|holiday|santa/i.test(text);

export type Words = { text: string; href?: string };
/** Finds the web addresses in some words, so they can be tapped. Only the owner and co-owners write these. */
export function withLinks(text: string): Words[] {
  const out: Words[] = [];
  let at = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const url = m[0].replace(/[.,!?;:)\]]+$/, "");
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: url, href: url });
    at = m.index + url.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** A web address on a line of its own becomes the button. "Join in: https://..." names it. */
export function announcementButton(text: string): { rest: string; button: { label: string; href: string } | null } {
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    const m = /^(?:([^:]{1,28}):\s*)?(https?:\/\/\S+)$/.exec(line.trim());
    if (!m) continue;
    lines.splice(i, 1);
    return { rest: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), button: { label: m[1] ?? (/\/verify(\.html)?$/.test(m[2]!) ? "Apply now" : "Open link"), href: m[2]! } };
  }
  return { rest: text, button: null };
}

const COLORS = ["#ffd400", "#45d8ff", "#ff7ebd", "#8dff6e", "#ff8a4c", "#b9a0ff"];
/** Every announcement gets its own color, and its parts carry on from there. Text on these is always black. */
export const announcementColor = (id: string, part = 0) => COLORS[([...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) + part) % COLORS.length]!;
