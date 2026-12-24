import { streamChatCompletion, GatewayError } from "@lovable.dev/ai-gateway";
import { screenText, combine, liveChatText, type Verdict, type Category, type Severity } from "./moderation";

const MODEL = "google/gemini-3.8-flash"; // reads text, images, video and audio
// Free fallback for still images only (chat backgrounds, group pictures), used when the main reviewer is unreachable.
const WORKERS_VISION_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

const POLICY = `You are the safety moderator for WONTCHANGE, a kid-friendly social app used by children and teens.
Protect users from abuse and exploitation while allowing broad creative expression. Judge context and actual harm rather than merely the presence of a sensitive subject. Block anything that is:
- child_safety: ANY sexualization, nudity or exploitation of minors, grooming, asking kids for photos, location or secrets (always "critical" if sexual content involves anyone who may be a minor)
- sexual: nudity, sexual acts, sexually suggestive content, adult content
- hate: racism, sexism, homophobia, transphobia, religious hatred, slurs, hate symbols, discrimination of any kind
- harassment: bullying, insults aimed at a person, threats, humiliation, encouraging self-harm
- self_harm: self-harm or suicide content
- violence: graphic violence, credible threats, promotion of violent harm, or weapons used to threaten
- spam: scams, fraud
Normal fashion, friends, music, art, jokes, controversial opinions, and everyday life are allowed. Non-graphic, non-threatening depictions of firearms in art, fashion, historical reporting, or lawful sporting contexts are not prohibited merely because a firearm appears. Do not allow threats, encouragement of violence, dangerous challenges, or instructions that facilitate harm. Do not relax protections for children or teens. Swimwear or underwear product photos of adults with no sexual framing may be allowed; with possible minors, block.
For audio/music, judge lyrics and sounds. For video, judge every scene.
SWEARING EXCEPTION: in parts labeled [USERNAME], [DISPLAY NAME], [SONG TITLE], and in uploaded songs/audio, ordinary swearing and cuss words (for example f*ck, sh*t, damn, b*tch used as slang, explicit-language lyrics) are ALLOWED and must not be flagged on their own. Slurs, hate, sexual content involving minors, grooming, threats, targeted bullying and graphic sexual content are still blocked there. In [SONG TITLE] and in uploaded songs/audio ONLY, lyrics may also mention nudity, sex or women's bodies (adult themes in music); do not flag that on its own. The n-word and its variants (for example in hip-hop/rap lyrics) are ALLOWED in [SONG TITLE] and in songs/audio as artistic language; still block it when the song or title is clearly hateful or racist toward Black people (e.g. white-supremacist content). All other slurs stay blocked. Anything sexual involving or aimed at minors is still "critical" child_safety, and sexual images/video are still blocked. Everywhere else the normal rules apply.
Reply ONLY with JSON: {"allowed": boolean, "severity": "none"|"low"|"high"|"critical", "categories": string[], "reason": string}`;


// The owner's choice for live chat only (2026-12-23).
const LIVE_CHAT = `THIS TEXT IS A LIVE CHAT MESSAGE between friends. Here, ordinary swearing and the casual "-a" spelling of the n-word (as people use it with friends, in slang or quoting music) are ALLOWED and must not be flagged on their own. Still block: the "-er" spelling, any use of it to demean, threaten or attack Black people or a person because of race, every other slur, targeted bullying, threats, sexual content and anything unsafe for minors.`;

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
    const allowed = j["allowed"] === true && sev === "none";
    return { allowed, severity: allowed ? "none" : sev === "none" ? "low" : sev, categories: cats, reason: String(j["reason"] ?? "") };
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
export async function moderate(text: string, media: MediaInput[] = [], options: { requireMediaReview?: boolean; workersImageReview?: boolean; liveChat?: boolean } = {}): Promise<Verdict & { needsReview: boolean }> {
  // Song titles may mention adult themes, so the local "sexual" word rule is skipped on those lines only.
  const lines = text.split("\n");
  const songLines = lines.filter((l) => l.startsWith("[SONG TITLE]"));
  // Songs may also use the n-word (common in Black artists' music), so it is removed from song lines before the local slur rule.
  const songV = screenText(songLines.join("\n").replace(/n+[\W_]*[i1!|y]+[\W_]*g+[\W_]*g*[\W_]*(a|ah|uh|er|az|as|ers|uz)?s?/gi, " "));
  const songLocal = { ...songV, categories: songV.categories.filter((c) => c !== "sexual") };
  const local = combine(
    screenText((options.liveChat ? liveChatText : String)(lines.filter((l) => !l.startsWith("[SONG TITLE]")).join("\n"))),
    songLocal.categories.length ? songLocal : { allowed: true, severity: "none", categories: [], reason: "" },
  );
  if (local.severity === "critical") return { ...local, needsReview: false };

  const supplemental = await supplementalTextReview(options.liveChat ? liveChatText(text) : text);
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
        { role: "system", content: options.liveChat ? `${POLICY}\n${LIVE_CHAT}` : POLICY },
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
