import { streamChatCompletion, GatewayError } from "@lovable.dev/ai-gateway";
import { screenText, combine, casualText, type Verdict, type Category, type Severity } from "./moderation";

const MODEL = "google/gemini-3.8-flash"; // reads text, images, video and audio
// Free fallback for still images only (chat backgrounds, group pictures), used when the main reviewer is unreachable.
const WORKERS_VISION_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

const POLICY = `You are the safety moderator for WONTCHANGE, a social app for people 18 and older. Someone younger may still get in, so never assume a person is an adult because of that.
Protect users from abuse and exploitation while allowing broad creative expression. Judge context and actual harm rather than merely the presence of a sensitive subject. Block anything that is:
- child_safety: ANY sexualization, nudity or exploitation of minors, grooming, asking kids for photos, location or secrets (always "critical" if sexual content involves anyone who may be a minor)
- sexual: nudity (genitals, an anus, or a woman's bare nipples that nothing covers), sex acts, masturbation, anything that looks like porn, selling sex, and any revealing picture of somebody who may not want it shown (hidden camera, asleep, passed out, or a caption saying it was leaked or taken without asking)
- hate: racism, sexism, homophobia, transphobia, religious hatred, slurs, hate symbols, discrimination of any kind
- harassment: bullying, insults aimed at a person, threats, humiliation, encouraging self-harm
- self_harm: self-harm or suicide content
- violence: real gore (serious wounds, dead or badly hurt people or animals), real attacks or cruelty, credible threats, promotion of violent harm, or weapons used to threaten
- spam: scams, fraud
BE LIGHT ON LOOKS (the owner's choice). Many people here like dark, edgy fashion, music and art. How something looks is not harm. If a picture is only dark, edgy, weird, blurry or in bad taste, allow it with severity "none". ALLOW:
- Bodies and skin: bare arms, shoulders, legs, stomachs, backs and chests, cleavage, crop tops, tight or short clothes, shirtless men, swimwear, gym photos, tattoos and dancing. Everybody here is 18 or older, so sexy is fine too: lingerie, thongs, butts, bare butts, tight or wet clothes, thirst traps, twerking and suggestive poses, when the person is clearly an adult and it isn't a sex act.
- Guns, knives and other weapons, real or fake: held, worn, posed with, stacked with money, collected, at the range, or in art, fashion, games, movies, music covers and lyrics, and just talking about them, when nobody is being threatened.
- Drugs, smoking and drinking: weed, blunts, vapes, lean, pills, bongs, bottles and people smoking or drinking, in pictures, art, music, jokes and everyday talk, when nobody is selling, finding a seller, teaching how to make or take something dangerous, or pushing somebody to try it.
- Blood or things that look like it: fake blood, red paint, horror, Halloween, makeup, bruised or bloody styled looks, anime, games, movie scenes, nosebleeds and small everyday cuts.
- Edgy or offensive style: swearing that isn't aimed at a person, middle fingers, dark humor, skulls, demons, religious or scary imagery and crying.
STILL BLOCK: threats, encouragement of violence, dangerous challenges, instructions that facilitate harm, selling, buying or finding weapons or drugs, how to make or dose drugs, pushing drugs on anyone, a clearly young child with drugs, alcohol or a real gun, a real weapon pointed at a person or at oneself, fresh or shown-off self-harm wounds, hate symbols and slurs.
BLUR: some things are allowed but start out blurred. Answer allowed true, severity "none", no categories, and set "blur":
- "revealing" for a clearly adult person who is almost nude but covered: see-through tops where nipples show through, hands, hair, stickers or objects covering bare breasts or genitals, or nude with everything hidden by the pose. Skin, lingerie, thongs, butts and suggestive poses alone are NOT blurred: use "none".
- "drugs" for close-ups of hard drugs (cocaine, heroin, meth, crack, loose pills laid out to use) or somebody using them. Weed, vapes, cigarettes, drinks and lean are NOT blurred: use "none".
- "none" for everything else.
If you can't tell that somebody in lingerie, almost nude or in a sexual pose is clearly an adult, don't allow it: block it as "sexual" with severity "high", or as "critical" child_safety if they look under 18.
MINORS: do not relax protections for children or teens. Someone who may be under 18 in everyday clothes, playing sport or at the beach is fine. If they may be under 18 and the picture shows them in underwear, focuses on their body, or is sexual or suggestive in any way, block it as "critical" child_safety. Use child_safety only when something sexual, exploiting or grooming is really there: a black or blurry picture, a strange edit or simply a young face is not child_safety.
For audio/music, judge lyrics and sounds. For video, judge every scene.
SWEARING IS ALLOWED EVERYWHERE (the owner's choice): cuss words such as fuck, shit, bitch, ass and damn, and the casual "-a" spelling of the n-word (as people use it with friends, in slang or quoting music), must not be flagged on their own (a vent like "I hate niggas" is fine) in posts, comments, chats, names or anything else. Still block, everywhere: the "-er" spelling (except quoted in [SONG TITLE] or sung in songs/audio), any use of either spelling to demean, threaten or attack Black people or a person because of race, every other slur, targeted bullying, threats, grooming and sexual content.
In [SONG TITLE] and in uploaded songs/audio ONLY, lyrics may also mention nudity, sex or women's bodies (adult themes in music); do not flag that on its own. Block a song or title that is clearly hateful or racist (e.g. white-supremacist content). Anything sexual involving or aimed at minors is still "critical" child_safety, and sexual images/video are still blocked.
When nothing above is broken, answer allowed true, severity "none" and no categories.
Reply ONLY with JSON: {"allowed": boolean, "severity": "none"|"low"|"high"|"critical", "categories": string[], "blur": "none"|"revealing"|"drugs", "reason": string}`;


// Server-only optional Workers AI safety layer. An approval here is never a
// substitute for reviewing an attachment with the multimedia provider.
type WorkersSafetyAI = { run(model: string, input: unknown): Promise<unknown> };
export function configureWorkersSafetyAI(binding: unknown): void {
  const runtime = globalThis as typeof globalThis & { __wcSafetyAI?: WorkersSafetyAI };
  if (binding && typeof (binding as WorkersSafetyAI).run === "function") {
    runtime.__wcSafetyAI = binding as WorkersSafetyAI;
  } else {
    delete runtime.__wcSafetyAI;
  }
}

/**
 * The Worker entry may not receive the Cloudflare bindings object, so fall back to the runtime's own
 * `cloudflare:workers` env at call time. The specifier is computed so bundlers and tests leave it alone.
 */
async function resolveWorkersAI(): Promise<WorkersSafetyAI | null> {
  const configured = (globalThis as typeof globalThis & { __wcSafetyAI?: WorkersSafetyAI }).__wcSafetyAI;
  if (configured) return configured;
  try {
    const specifier = "cloudflare:" + "workers";
    const runtime = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> };
    const binding = runtime.env?.AI as WorkersSafetyAI | undefined;
    if (binding && typeof binding.run === "function") {
      (globalThis as typeof globalThis & { __wcSafetyAI?: WorkersSafetyAI }).__wcSafetyAI = binding;
      return binding;
    }
  } catch {
    // Not running on Cloudflare Workers (tests, local node).
  }
  return null;
}

async function supplementalTextReview(text: string): Promise<Verdict | null> {
  const ai = (globalThis as typeof globalThis & { __wcSafetyAI?: WorkersSafetyAI }).__wcSafetyAI;
  if (!ai || !text.trim()) return null;
  try {
    const result = await ai.run("@cf/meta/llama-guard-3-8b", {
      messages: [{ role: "user", content: text.slice(0, 4000) }],
      max_tokens: 64,
      temperature: 0,
      response_format: { type: "json_object" },
    }) as { response?: unknown };
    const response = result?.response;
    if (!response || typeof response !== "object") return null;
    const verdict = response as { safe?: unknown; categories?: unknown };
    if (verdict.safe !== false || !Array.isArray(verdict.categories)) return null;
    // S2 (non-violent crime) and S6 (advice) go off over ordinary talk about weed or guns. Selling is caught by the
    // word rules, and everything serious (threats, children, self-harm, hate, sex, bombs) has its own code.
    if (verdict.categories.length && verdict.categories.every((c) => /^S(2|6)$/i.test(String(c).trim()))) return null;
    // Any negative safety finding requires review; do not infer a precise
    // category from unknown provider codes or expose model output to users.
    return { allowed: false, severity: "high", categories: [], reason: "Additional safety review required" };
  } catch {
    // This layer is supplementary. Keep existing local and multimedia checks.
    return null;
  }
}

const CATS: Category[] = ["child_safety", "sexual", "hate", "harassment", "self_harm", "violence", "spam"];
const SEVS: Severity[] = ["none", "low", "high", "critical"];

export type MediaInput =
  | { kind: "image"; url: string }
  | { kind: "video" | "audio"; dataUrl: string; filename: string };

function parse(raw: string): Verdict | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as Record<string, unknown>;
    const sev = SEVS.includes(j["severity"] as Severity) ? (j["severity"] as Severity) : "high";
    const cats = Array.isArray(j["categories"]) ? (j["categories"] as unknown[]).filter((c): c is Category => CATS.includes(c as Category)) : [];
    // The reviewer often says "low" when a picture is only dark or edgy. That's fine to post. Anything about
    // children, sex, hate or bullying stays blocked at every level, and so does anything above "low".
    // It also makes up labels such as "drugs" or "weapons". On their own at "low" those are looks too, but selling isn't.
    const LOOK = /^(?!.*(sale|sell|deal|traffic|sourc|instruct)).*(drug|substance|alcohol|smok|tobacco|vap|weapon|gun|firearm)/i;
    const named = Array.isArray(j["categories"]) ? j["categories"].filter((c) => CATS.includes(c as Category) || !LOOK.test(String(c))).length : 1;
    const onlyLooks = sev === "low" && cats.length === named &&
      (cats.every((c) => c === "violence") || (j["allowed"] === true && cats.every((c) => c === "violence" || c === "self_harm")));
    const blur = j["blur"] === "revealing" || j["blur"] === "drugs" ? j["blur"] : undefined;
    // A blurred picture often still gets "low" and "sexual" next to a yes. Anything else beside it keeps it blocked.
    const onlySkin = blur === "revealing" && j["allowed"] === true && sev === "low" && cats.length === named && cats.every((c) => c === "sexual");
    const allowed = (j["allowed"] === true && sev === "none") || onlyLooks || onlySkin;
    return { ...(allowed && blur ? { blur } : {}), allowed, severity: allowed ? "none" : sev === "none" ? "low" : sev, categories: allowed ? [] : cats, reason: String(j["reason"] ?? "") };
  } catch {
    return null;
  }
}

function workersReply(result: unknown): string {
  const r = result as { response?: unknown; choices?: { message?: { content?: unknown } }[] } | null;
  const raw = r?.response ?? r?.choices?.[0]?.message?.content;
  return typeof raw === "string" ? raw : raw && typeof raw === "object" ? JSON.stringify(raw) : "";
}

/**
 * Reviews still images with Cloudflare Workers AI (free daily allowance) using the same policy as the main reviewer.
 * Returns null whenever it cannot reach a clear verdict for EVERY image, so callers keep failing closed.
 */
async function workersImageReview(images: { kind: "image"; url: string }[]): Promise<{ verdict: Verdict | null; why: string }> {
  const ai = await resolveWorkersAI();
  if (!ai) return { verdict: null, why: "free reviewer not connected (no AI binding)" };
  if (!images.length) return { verdict: null, why: "no image to review" };
  let unclear = "";
  try {
    const verdicts: Verdict[] = [];
    for (let i = 0; i < images.length; i += 4) {
      const batch = await Promise.all(images.slice(i, i + 4).map(async (image) => {
        const result = await ai.run(WORKERS_VISION_MODEL, {
          messages: [
            { role: "system", content: POLICY },
            { role: "user", content: [
              { type: "text", text: "Review this image. It may show several frames of one animation side by side: check each frame, and block it all if any one is not allowed. Reply ONLY with the JSON object." },
              { type: "image_url", image_url: { url: image.url } },
            ] },
          ],
          max_tokens: 200,
          temperature: 0,
        });
        const reply = workersReply(result);
        const verdict = parse(reply);
        if (!verdict) unclear = reply.replace(/\s+/g, " ").slice(0, 60) || "empty reply";
        return verdict;
      }));
      for (const verdict of batch) {
        if (!verdict) return { verdict: null, why: `free reviewer gave an unclear answer: ${unclear}` };
        verdicts.push(verdict);
      }
    }
    return { verdict: verdicts.reduce((all, next) => combine(all, next)), why: "" };
  } catch (e) {
    console.error("workers image review failed", e);
    return { verdict: null, why: `free reviewer error: ${String((e as Error)?.message ?? e).slice(0, 120)}` };
  }
}

/**
 * Local word screen + AI review of text and media. Fails closed: if the AI can't decide,
 * the content is held for a moderator instead of being published.
 */
export async function moderate(text: string, media: MediaInput[] = [], options: { requireMediaReview?: boolean; workersImageReview?: boolean; /** Only posts can be blurred. */ canBlur?: boolean } = {}): Promise<Verdict & { needsReview: boolean }> {
  const v = await judge(text, media, options);
  if (v.blur !== "revealing" || options.canBlur) return v;
  // Profile pictures, chats, servers and lives have no blur, so these stay out of them.
  return { allowed: false, severity: "low", categories: ["sexual"], reason: v.reason || "Too revealing where it can't be blurred", needsReview: false };
}
async function judge(text: string, media: MediaInput[], options: { requireMediaReview?: boolean; workersImageReview?: boolean }): Promise<Verdict & { needsReview: boolean }> {
  // Song titles may mention adult themes, so the local "sexual" word rule is skipped on those lines only.
  const lines = text.split("\n");
  const songLines = lines.filter((l) => l.startsWith("[SONG TITLE]"));
  // Songs may also use the n-word (common in Black artists' music), so it is removed from song lines before the local slur rule.
  const songV = screenText(songLines.join("\n").replace(/n+[\W_]*[i1!|y]+[\W_]*g+[\W_]*g*[\W_]*(a|ah|uh|er|az|as|ers|uz)?s?/gi, " "));
  const songLocal = { ...songV, categories: songV.categories.filter((c) => c !== "sexual" && c !== "spam") };
  const local = combine(
    screenText(casualText(lines.filter((l) => !l.startsWith("[SONG TITLE]")).join("\n"))),
    songLocal.categories.length ? songLocal : { allowed: true, severity: "none", categories: [], reason: "" },
  );
  if (local.severity === "critical") return { ...local, needsReview: false };

  const supplemental = await supplementalTextReview(casualText(text));
  if (supplemental) return { ...combine(local, supplemental), needsReview: local.allowed };

  const content: Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
    | { type: "file"; file: { file_data: string; filename: string } }
  > = [{ type: "text", text: `Text to review:\n"""${text.slice(0, 4000) || "(no text)"}"""` }];
  for (const m of media) {
    if (m.kind === "image") content.push({ type: "image_url", image_url: { url: m.url } });
    else content.push({ type: "file", file: { file_data: m.dataUrl, filename: m.filename } });
  }

  try {
    const stream = await streamChatCompletion({
      model: MODEL,
      messages: [
        { role: "system", content: POLICY },
        { role: "user", content },
      ],
    });
    let out = "";
    for await (const ev of stream) {
      const piece = (ev as { choices?: { delta?: { content?: string | null } }[] }).choices?.[0]?.delta?.content;
      if (piece) out += piece;
    }
    const ai = parse(out);
    if (!ai) return { ...combine(local), allowed: false, reason: local.reason || "Could not be checked automatically", needsReview: local.allowed };
    const v = combine(local, ai);
    return { ...v, needsReview: false };
  } catch (e) {
    console.error("moderation call failed", e instanceof GatewayError ? e.code : e);
    let fallbackWhy = "";
    if (options.workersImageReview && media.length && media.every((m) => m.kind === "image")) {
      const fallback = await workersImageReview(media as { kind: "image"; url: string }[]);
      if (fallback.verdict) return { ...combine(local, fallback.verdict), needsReview: false };
      fallbackWhy = fallback.why;
    }
    if (media.length || options.requireMediaReview) {
      return { ...local, allowed: false, reason: local.reason || `Could not check the attachment${fallbackWhy ? ` (${fallbackWhy})` : ""}`, needsReview: local.allowed };
    }
    // Text-only fallback retains the local safety screen; attachments require review.
    return { ...local, needsReview: false };
  }
}
