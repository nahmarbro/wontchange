/**
 * Challenges: a daily and a weekly prompt, each with its own hashtag. Nothing is stored — the current prompt is
 * worked out from the date (UTC), so everyone sees the same one and posts join in just by using the hashtag.
 */
export type Challenge = { kind: "daily" | "weekly"; tag: string; title: string; prompt: string; endsAt: Date };
type Prompt = { tag: string; title: string; prompt: string };

export const DAILY_PROMPTS: Prompt[] = [
  { tag: "mirrorcheck", title: "Mirror check", prompt: "Show today's fit in front of a mirror." },
  { tag: "shoeoftheday", title: "Shoe of the day", prompt: "Show off the shoes you're wearing." },
  { tag: "allblack", title: "All black", prompt: "A fit with nothing but black." },
  { tag: "thriftfind", title: "Thrift find", prompt: "Wear something you found second-hand." },
  { tag: "colorpop", title: "Colour pop", prompt: "One bright colour, everything else calm." },
  { tag: "accessoryonly", title: "Accessory focus", prompt: "Make the accessory the star: bag, hat, chain, glasses." },
  { tag: "comfortfit", title: "Comfort fit", prompt: "Your comfiest outfit that still looks good." },
  { tag: "layers", title: "Layers", prompt: "Three layers or more." },
  { tag: "throwback", title: "Throwback", prompt: "Recreate a look from years ago." },
  { tag: "oneweirdthing", title: "One weird thing", prompt: "A fit with one odd piece that somehow works." },
  { tag: "denimday", title: "Denim day", prompt: "Denim on denim, or denim any way you like." },
  { tag: "monochrome", title: "Monochrome", prompt: "Pick a single colour and go head to toe." },
  { tag: "rainyfit", title: "Rainy-day fit", prompt: "Dress for weather you'd rather skip." },
  { tag: "handmade", title: "Handmade", prompt: "Something you made, customised or fixed yourself." },
];

export const WEEKLY_PROMPTS: Prompt[] = [
  { tag: "sevendaysevenfits", title: "Seven days, seven fits", prompt: "Post a different fit every day this week." },
  { tag: "swapyourstyle", title: "Swap your style", prompt: "Dress like someone with the opposite style to yours." },
  { tag: "closetremix", title: "Closet remix", prompt: "Make a new look from clothes you already own." },
  { tag: "undertwentybucks", title: "Under $20", prompt: "A full fit that cost twenty dollars or less." },
  { tag: "themeweekgreen", title: "Green week", prompt: "Work green into every fit this week." },
  { tag: "decadefit", title: "Decade fit", prompt: "Dress from a past decade." },
  { tag: "techwear", title: "Utility week", prompt: "Pockets, straps and functional fits." },
  { tag: "bestfriendfit", title: "Matching fits", prompt: "Coordinate with a friend." },
];

const DAY = 86_400_000;
const dayIndex = (d: Date) => Math.floor(d.getTime() / DAY);
/** Weeks run Monday to Sunday (UTC); 1970-01-01 was a Thursday, so Mondays fall on day numbers ≡ 4 (mod 7). */
const weekIndex = (d: Date) => Math.floor((dayIndex(d) + 3) / 7);

export function dailyChallenge(now: Date = new Date()): Challenge {
  const i = dayIndex(now);
  return { kind: "daily", ...DAILY_PROMPTS[i % DAILY_PROMPTS.length], endsAt: new Date((i + 1) * DAY) };
}

export function weeklyChallenge(now: Date = new Date()): Challenge {
  const w = weekIndex(now);
  return { kind: "weekly", ...WEEKLY_PROMPTS[w % WEEKLY_PROMPTS.length], endsAt: new Date(((w + 1) * 7 - 3) * DAY) };
}

/** "5h left" / "2d 3h left" style label. */
export function timeLeft(endsAt: Date, now: Date = new Date()): string {
  const mins = Math.max(0, Math.floor((endsAt.getTime() - now.getTime()) / 60_000));
  if (mins < 60) return `${mins}m left`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h left`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
}
