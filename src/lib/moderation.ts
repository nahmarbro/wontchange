// Fast, local safety screen. Runs before the AI check so the worst content never leaves the server.
// Client-safe: no secrets here. The AI check lives in moderation.server.ts.

export type Severity = "none" | "low" | "high" | "critical";
export type Category =
  | "child_safety"
  | "sexual"
  | "hate"
  | "harassment"
  | "self_harm"
  | "violence"
  | "spam";

export type Verdict = {
  allowed: boolean;
  severity: Severity;
  categories: Category[];
  reason: string;
  /** Fine to post, but it starts out blurred. */
  blur?: "revealing" | "drugs";
};

export const SAFE: Verdict = { allowed: true, severity: "none", categories: [], reason: "" };

/** Lowercase, undo common letter swaps (3→e, 0→o, $→s…) and drop separators so "k.y.s" and "h4te" still match. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[@4]/g, "a")
    .replace(/3/g, "e")
    .replace(/[1!|]/g, "i")
    .replace(/0/g, "o")
    .replace(/[$5]/g, "s")
    .replace(/7/g, "t")
    .replace(/[^a-z\s]/g, "")
    .replace(/(.)\1{2,}/g, "$1$1");
}

type Rule = { re: RegExp; category: Category; severity: Exclude<Severity, "none">; reason: string };

const GOODS = "(weed|bud|zaza|edibles|carts|pills|percs?|percocets?|xans?|xanax|addy|adderall|lean|molly|coke|cocaine|fent|fentanyl|meth|heroin|acid|shrooms|ketamine|drugs|guns?|glocks?|pistols?|ammo)";

// Patterns run on the normalized text and on a squashed copy without spaces.
const RULES: Rule[] = [
  // Child sexual exploitation — always critical, never allowed.
  { re: /\b(child|kid|minor|underage|preteen|teen)\s*(porn|nudes?|sex|xxx)\b/, category: "child_safety", severity: "critical", reason: "Sexual content involving minors" },
  { re: /\b(cp|csam|pedo|pedophil\w*|paedo\w*|loli(con)?|shota(con)?|jailbait)\b/, category: "child_safety", severity: "critical", reason: "Child exploitation terms" },
  { re: /\b(child(ren)?|kids?|minors?|underage|preteens?)\s*lovers?\b/, category: "child_safety", severity: "critical", reason: "Child exploitation terms" },
  { re: /(childporn|kidporn|underagenudes|preteennudes|jailbait|pedophile|csam)/, category: "child_safety", severity: "critical", reason: "Child exploitation terms" },
  { re: /\b(send|show|trade|sell)\s+(me\s+)?(your\s+)?(nudes?|pics?\s+naked)\b/, category: "child_safety", severity: "high", reason: "Requesting intimate images" },
  { re: /\b(how\s+old\s+are\s+you|whats\s+your\s+address|where\s+do\s+you\s+live|meet\s+me\s+alone|dont\s+tell\s+your\s+(mom|dad|parents))\b/, category: "child_safety", severity: "high", reason: "Possible grooming behaviour" },
  // Sexual content.
  { re: /\b(porn\w*|xxx|nudes?|naked|sex(ting|y)?|onlyfans|horny|blowjob|dick\s*pic|boobs|tits)\b/, category: "sexual", severity: "high", reason: "Sexual content" },
  // Hate & discrimination (slurs and dehumanizing phrases).
  { re: /\b(nigg(a|er|ers|as)|nigga|chink|spic|kike|wetback|gook|raghead|towelhead|tranny|faggot|fag|dyke|retard(ed)?|coon)\b/, category: "hate", severity: "high", reason: "Slur or hateful language" },
  { re: /(nigger|nigga|faggot|kike|wetback|tranny)/, category: "hate", severity: "high", reason: "Slur or hateful language" },
  { re: /\b(women|girls|men|blacks?|whites?|asians?|jews?|muslims?|gays?|immigrants?|mexicans?)\s+(are|r)\s+(inferior|animals|trash|subhuman|stupid|disgusting)\b/, category: "hate", severity: "high", reason: "Discrimination against a group" },
  { re: /\b(go\s+back\s+to\s+your\s+country|white\s+power|heil\s+hitler|sieg\s+heil|gas\s+the)\b/, category: "hate", severity: "high", reason: "Hateful language" },
  { re: /\b(women\s+belong\s+in\s+the\s+kitchen|make\s+me\s+a\s+sandwich)\b/, category: "hate", severity: "low", reason: "Sexist language" },
  // Bullying & harassment.
  { re: /\b(kys|kill\s+(your\s*self|urself|yourself)|go\s+die|nobody\s+(likes|loves)\s+you|you\s+should\s+die|end\s+your\s+life)\b/, category: "harassment", severity: "high", reason: "Bullying or telling someone to hurt themselves" },
  { re: /(killyourself|killurself|godie)/, category: "harassment", severity: "high", reason: "Bullying" },
  { re: /\b(you(re|\s+are)?|ur|u\s+r)\s+(ugly|fat|worthless|a\s+loser|stupid|an\s+idiot|pathetic|disgusting)\b/, category: "harassment", severity: "low", reason: "Insulting another person" },
  // Self-harm & violence.
  { re: /\b(i\s+want\s+to\s+die|cut\s+myself|suicide)\b/, category: "self_harm", severity: "high", reason: "Self-harm concern" },
  { re: /\b(i\s+will|im\s+going\s+to|gonna)\s+(kill|shoot|stab|hurt)\s+(you|him|her|them)\b/, category: "violence", severity: "high", reason: "Threat of violence" },
  // Talking about drugs and guns is fine. Selling them here isn't.
  { re: new RegExp(`\\b(selling|(hmu|dm|text|hit\\s+me(\\s+up)?)(\\s+me)?\\s+(for|if\\s+(you|u)\\s+(need|want))|(need|got)\\s+a\\s+plug\\s+for)\\s+((some|the|my|a|cheap|good|real)\\s+){0,2}${GOODS}\\b|\\b${GOODS}\\s+for\\s+sale\\b`), category: "spam", severity: "low", reason: "Selling drugs or weapons" },
];

// Names that would pass for the people who run the app.
const RESERVED = /^(owner|admins?|administrator|staff|support|mods?|moderators?|official|wontchange(team|support|staff|official)?|apple(support)?)$/;
/** Why somebody can't sign up with this username, or null. Lighter than the check on posts: only the worst words, and pretending to be staff. */
export function nameProblem(username: string): string | null {
  if (RESERVED.test(username.toLowerCase().replace(/_/g, ""))) return "That username is taken. Try another one.";
  const found = screenText(casualText(username.replace(/_/g, " ")) + " " + casualText(username.replace(/_/g, "")));
  return found.categories.some((c) => c === "child_safety" || c === "hate") ? "You can't use that username. Try another one." : null;
}
/** Tags people can use on a post, but that the app shouldn't put up on the front of Explore for everybody. */
export const fineToFeature = (tag: string) => screenText(casualText(tag.replace(/_/g, " "))).allowed && !/^(cum(m?ing|shot|slut)?(rn)?|dicks?|cocks?|milfs?|rape.*)$|porn|onlyfans|pussy|boobs|fuck|slut|whore/.test(tag);

const RANK: Record<Severity, number> = { none: 0, low: 1, high: 2, critical: 3 };

export function maxSeverity(a: Severity, b: Severity): Severity {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Screens text with the local rules. Anything matched is blocked: these rules hold even though the app is 18+. */
export function screenText(text: string): Verdict {
  if (!text.trim()) return SAFE;
  const norm = normalize(text);
  const squashed = norm.replace(/\s+/g, "");
  let severity: Severity = "none";
  const categories = new Set<Category>();
  const reasons: string[] = [];
  for (const r of RULES) {
    if (r.re.test(norm) || r.re.test(squashed)) {
      severity = maxSeverity(severity, r.severity);
      categories.add(r.category);
      if (!reasons.includes(r.reason)) reasons.push(r.reason);
    }
  }
  if (severity === "none") return SAFE;
  return { allowed: false, severity, categories: [...categories], reason: reasons.join("; ") };
}

// The casual spelling people use with friends. The hard R is a slur wherever it shows up, so it isn't here.
const CASUAL = /n+[i1!|]+g{2,}(?:a+h?|uh)[sz]?/gi;
/** Lets the casual word through everywhere (the owner's choice). Aimed at people with hate, it doesn't. */
export function casualText(text: string): string {
  const plain = text.toLowerCase().replace(/[1!|]/g, "i").replace(/[^a-z]+/g, " "), word = "n+i+g{2,}[a-z]*?";
  // Names have no spaces, so "killallniggas" counts the same as "kill all niggas". Hanging out with people is fine, and so is
  // "i hate niggas": people say it about whoever is annoying them (the owner's choice).
  const aimed = new RegExp(
    `(?<!s)(?:kill|lynch) ?(?:(?:all|the|these|them|every|you) ?)*n+i+g{2,}|hang ?(?:(?:all|the|these|every) ?)+n+i+g{2,}|hate ?(?:all ?)?(?:the ?|these ?)?black ?n+i+g{2,}|${word} ?(?:are|r) ?(?:all ?)?(?:animals|monkeys|apes|inferior|subhuman|less than)|${word} ?should ?(?:all ?)?(?:die|hang|burn|be (?:killed|shot|slaves))`,
  );
  return aimed.test(plain) ? text : text.replace(CASUAL, "homie");
}

/** Combine verdicts: blocked if any is blocked, highest severity wins. */
export function combine(...vs: Verdict[]): Verdict {
  return vs.reduce<Verdict>(
    (acc, v) => ({
      allowed: acc.allowed && v.allowed,
      severity: maxSeverity(acc.severity, v.severity),
      categories: [...new Set([...acc.categories, ...v.categories])],
      reason: [acc.reason, v.reason].filter(Boolean).join("; "),
      // One cover is enough, and this one is the stricter of the two.
      ...(acc.blur || v.blur ? { blur: acc.blur === "revealing" || v.blur === "revealing" ? ("revealing" as const) : ("drugs" as const) } : {}),
    }),
    SAFE,
  );
}

/** Friendly message shown to the person whose post was stopped. */
export function blockedMessage(v: Verdict): string {
  if (v.categories.includes("child_safety"))
    return "This can't be posted. Content that could harm children is never allowed here, and it has been sent to our safety team.";
  if (v.categories.includes("self_harm"))
    return "We didn't post this. If you're going through something hard, please talk to someone you trust. In the US you can call or text 988 any time.";
  if (v.categories.includes("hate")) return "We didn't post this. Hateful, racist or sexist words aren't allowed here. Everyone deserves respect.";
  if (v.categories.includes("harassment")) return "We didn't post this. Bullying or putting people down isn't allowed. Try saying it kindly.";
  if (v.categories.includes("sexual")) return "We didn't post this. Nudity and sexual content aren't allowed here. Very revealing photos can only go in posts and stories.";
  return "We didn't post this because it breaks our community rules.";
}
