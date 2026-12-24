import { supabase } from "@/integrations/supabase/client";
import { stillFirework } from "./fireworks";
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

/** What's on the card, top to bottom. A quiet year still gets a card worth posting. */
export function recapRows(r: Recap): [label: string, value: string][] {
  const joined = new Date(r.joined);
  const rows: [string, string | null][] = [
    ["Fits", r.fits ? count(r.fits) : null],
    ["Likes", r.fits ? count(r.likes) : null],
    ["Followers", count(r.followers)],
    ["Top tag", r.topTag && `#${r.topTag}`],
    ["Biggest month", r.fits > 1 ? r.bestMonth : null],
    ["First fit", r.fits ? null : "2027"],
    ["Here since", joined.getFullYear() === 2026 ? joined.toLocaleString("en-US", { month: "long" }) : null],
  ];
  return rows.filter((row): row is [string, string] => !!row[1]);
}

/** Draws the card on the phone. Nothing is uploaded until somebody posts it. */
export async function drawRecap(r: Recap): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  await Promise.all(["800 90px Syne", "500 40px 'Space Grotesk'", "700 40px 'Space Grotesk'"].map((f) => document.fonts?.load(f).catch(() => null)));
  const display = "Syne, 'Space Grotesk', sans-serif", body = "'Space Grotesk', sans-serif";
  const fit = (text: string, weight: number, size: number, font: string, width: number) => {
    do ctx.font = `${weight} ${size}px ${font}`; while (ctx.measureText(text).width > width && (size -= 2) > 20);
  };
  const rows = recapRows(r), step = 92, first = H - PAD - (rows.length - 1) * step, year = first - 130;
  ctx.fillStyle = "#050507"; ctx.fillRect(0, 0, W, H);
  stillFirework(ctx, 230, year - 330, 260, "150,200,255", 77);
  stillFirework(ctx, 700, year - 300, 520, "255,196,92", 2026);
  // Dark behind the words, so no spark runs through a number.
  for (const [from, to, y, h] of [[0.85, 0, 0, 220], [0, 0.94, year + 10, 60]] as const) {
    const shade = ctx.createLinearGradient(0, y, 0, y + h);
    shade.addColorStop(0, `rgba(5,5,7,${from})`); shade.addColorStop(1, `rgba(5,5,7,${to})`);
    ctx.fillStyle = shade; ctx.fillRect(0, y, W, h);
  }
  ctx.fillStyle = "rgba(5,5,7,0.94)"; ctx.fillRect(0, year + 70, W, H);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 38px ${display}`; ctx.fillText("WONTCHANGE", PAD, 116);
  const brand = ctx.measureText("WONTCHANGE").width;
  ctx.textAlign = "right";
  fit(`@${r.username}`, 500, 38, body, W - PAD * 2 - brand - 40); ctx.fillText(`@${r.username}`, W - PAD, 116);
  ctx.textAlign = "left";
  fit("2026", 800, 420, display, W - PAD * 2);
  ctx.fillText("2026", PAD - 8, year);

  rows.forEach(([label, value], i) => {
    const y = first + i * step;
    ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(PAD, y - 64, W - PAD * 2, 2);
    ctx.fillStyle = "#b9b9c0"; ctx.font = `500 40px ${body}`; ctx.fillText(label, PAD, y);
    const room = W - PAD * 2 - ctx.measureText(label).width - 40;
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "right"; fit(value, 700, 54, body, room); ctx.fillText(value, W - PAD, y); ctx.textAlign = "left";
  });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"));
}
