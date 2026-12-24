import { supabase } from "@/integrations/supabase/client";
import { postLikes } from "./post-lookups";

export type Recap = { username: string; joined: string; fits: number; likes: number; followers: number; topTag: string | null; bestMonth: string | null };
type Row = { id: string; created_at: string; hashtags: string[] | null };

/** The one that shows up most, and the first of them when it's a tie. */
function most(list: string[]) {
  const counts = new Map<string, number>();
  for (const x of list) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Adds up a year. Likes from yourself don't count. */
export function addUp(userId: string, posts: Row[], likers: string[][]) {
  return {
    fits: posts.length,
    likes: likers.flat().filter((id) => id !== userId).length,
    topTag: most(posts.flatMap((p) => p.hashtags ?? [])),
    bestMonth: most(posts.map((p) => new Date(p.created_at).toLocaleString("en-US", { month: "long" }))),
  };
}

/** Your own 2026, read with your own account. Nothing about it is saved or shown to anybody else. */
export async function loadRecap(userId: string, username: string, joined: string): Promise<Recap> {
  const posts: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("posts").select("id, created_at, hashtags").eq("user_id", userId).eq("kind", "post").eq("status", "published")
      .gte("created_at", new Date(2026, 0, 1).toISOString()).lt("created_at", new Date(2027, 0, 1).toISOString()).order("created_at").range(from, from + 999);
    if (error) throw error;
    posts.push(...data);
    if (data.length < 1000) break;
  }
  const [likers, follows] = await Promise.all([
    Promise.all(posts.map(async (p) => (await postLikes(p.id)) ?? [])),
    // This function isn't in the generated types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any).rpc("wc6_follow_counts", { p_user: userId }) as Promise<{ data: { followers: number }[] | null; error: unknown }>,
  ]);
  if (follows.error) throw follows.error;
  return { username, joined, followers: Number(follows.data?.[0]?.followers ?? 0), ...addUp(userId, posts, likers) };
}

const W = 1080, H = 1350, PAD = 80;
const count = (n: number) => (n >= 10000 ? `${Math.floor(n / 1000)}K` : n.toLocaleString("en-US"));

/** The three lines on the card, biggest first. A quiet year still gets a card worth posting. */
export function recapLines(r: Recap): { big: string; small: string }[] {
  if (!r.fits) return [{ big: count(r.followers), small: r.followers === 1 ? "follower" : "followers" }, { big: "2027", small: "is when my first fit drops" }];
  return [
    { big: count(r.fits), small: r.fits === 1 ? "fit posted" : "fits posted" },
    { big: count(r.likes), small: r.likes === 1 ? "like" : "likes" },
    { big: count(r.followers), small: r.followers === 1 ? "follower" : "followers" },
  ];
}
export function recapNotes(r: Recap) {
  const joined = new Date(r.joined);
  return [
    r.topTag && `Most used tag: #${r.topTag}`,
    r.fits > 1 && r.bestMonth && `Biggest month: ${r.bestMonth}`,
    joined.getFullYear() === 2026 && `Here since ${joined.toLocaleString("en-US", { month: "long" })}`,
  ].filter((x): x is string => !!x);
}

/** Draws the card on the phone. Nothing is uploaded until somebody posts it. */
export async function drawRecap(r: Recap): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  await Promise.all([document.fonts?.load("800 90px Syne").catch(() => null), document.fonts?.load("500 40px 'Space Grotesk'").catch(() => null)]);
  const fit = (text: string, weight: number, size: number, font: string, width: number) => {
    do ctx.font = `${weight} ${size}px ${font}`; while (ctx.measureText(text).width > width && (size -= 2) > 20);
  };
  const display = "Syne, 'Space Grotesk', sans-serif", body = "'Space Grotesk', sans-serif";
  ctx.fillStyle = "#141a5e"; ctx.fillRect(0, 0, W, H);
  // One firework, going off behind the year.
  ctx.lineCap = "round"; ctx.lineWidth = 10;
  const colors = ["#ffd400", "#ff7ebd", "#ffffff"];
  for (let i = 0; i < 27; i++) {
    const a = (i / 27) * Math.PI * 2, near = 130, far = [330, 260, 390][i % 3]!, x = 850, y = 250;
    ctx.strokeStyle = colors[i % 3]!;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * near, y + Math.sin(a) * near); ctx.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far); ctx.stroke();
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 40px ${display}`; ctx.fillText("WONTCHANGE", PAD, 122);
  ctx.lineJoin = "round"; ctx.lineWidth = 28; ctx.strokeStyle = "#141a5e";
  ctx.font = `800 170px ${display}`;
  for (const [text, y] of [["My", 330], ["2026", 490]] as const) { ctx.strokeText(text, PAD - 6, y); ctx.fillText(text, PAD - 6, y); }
  const lines = recapLines(r);
  lines.forEach((line, i) => {
    const y = 700 + i * 150;
    ctx.fillStyle = "#ffd400"; fit(line.big, 800, 130, display, 460); ctx.fillText(line.big, PAD, y);
    const x = PAD + ctx.measureText(line.big).width + 28;
    ctx.fillStyle = "#ffffff"; fit(line.small, 700, 48, body, W - PAD - x); ctx.fillText(line.small, x, y);
  });
  const notes = recapNotes(r);
  notes.forEach((note, i) => { fit(note, 500, 38, body, W - PAD * 2); ctx.fillText(note, PAD, 1240 - 62 - (notes.length - 1 - i) * 52); });
  ctx.fillStyle = "#ffffff"; fit(`@${r.username}`, 700, 44, body, W - PAD * 2); ctx.fillText(`@${r.username}`, PAD, H - PAD);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"));
}
