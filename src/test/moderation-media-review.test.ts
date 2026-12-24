import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@lovable.dev/ai-gateway", () => ({
  streamChatCompletion: vi.fn(),
  GatewayError: class GatewayError extends Error {},
}));
import { streamChatCompletion } from "@lovable.dev/ai-gateway";
import { configureWorkersSafetyAI, couldNotCheck, moderate, type MediaInput } from "../lib/moderation.server";

const attachment: MediaInput = { kind: "image", url: "data:image/png;base64,AA==" };
const review = vi.mocked(streamChatCompletion);

describe("attachment safety review", () => {
  beforeEach(() => { review.mockReset(); });
  it("holds attachments when review is unavailable", async () => {
    review.mockRejectedValue(new Error("Temporary review service outage"));
    expect(await moderate("Hello", [attachment])).toMatchObject({ allowed: false, needsReview: true });
  });
  it("holds attachments when the review response cannot be interpreted", async () => {
    review.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: "Unavailable" } }] };
    })() as Awaited<ReturnType<typeof streamChatCompletion>>);
    expect(await moderate("Hello", [attachment])).toMatchObject({ allowed: false, needsReview: true });
  });
  it("allows a successfully reviewed benign attachment", async () => {
    review.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: JSON.stringify({allowed:true,severity:"none",categories:[],reason:""}) } }] };
    })() as Awaited<ReturnType<typeof streamChatCompletion>>);
    expect(await moderate("Hello", [attachment])).toMatchObject({ allowed: true, needsReview: false });
  });
});

describe("supplemental Workers AI review", () => {
  beforeEach(() => { review.mockReset(); });
  afterEach(() => { configureWorkersSafetyAI(undefined); });
  it("never treats a text approval as an attachment approval", async () => {
    const run = vi.fn().mockResolvedValue({ response: { safe: true, categories: [] } });
    configureWorkersSafetyAI({ run });
    review.mockRejectedValue(new Error("Media reviewer unavailable"));
    expect(await moderate("Hello", [attachment])).toMatchObject({ allowed: false, needsReview: true });
    expect(run).toHaveBeenCalledOnce();
    expect(review).toHaveBeenCalledOnce();
  });
  it("preserves full media review if supplemental AI is unavailable", async () => {
    configureWorkersSafetyAI({ run: vi.fn().mockRejectedValue(new Error("Unavailable")) });
    review.mockResolvedValue((async function* () {
      yield { choices: [{ delta: { content: JSON.stringify({allowed:true,severity:"none",categories:[],reason:""}) } }] };
    })() as Awaited<ReturnType<typeof streamChatCompletion>>);
    expect(await moderate("Hello", [attachment])).toMatchObject({ allowed: true, needsReview: false });
    expect(review).toHaveBeenCalledOnce();
  });
  it("holds content flagged by supplemental safety review", async () => {
    configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: { safe: false, categories: ["S1"] } }) });
    expect(await moderate("Example", [attachment])).toMatchObject({ allowed: false, needsReview: true });
    expect(review).not.toHaveBeenCalled();
  });
  it("holds audio and video if multimedia review is unavailable", async () => {
    configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: { safe: true, categories: [] } }) });
    review.mockRejectedValue(new Error("Unavailable"));
    for (const kind of ["audio", "video"] as const) {
      expect(await moderate("Example", [{ kind, dataUrl: "data:application/octet-stream;base64,AA==", filename: "fixture" }])).toMatchObject({ allowed: false, needsReview: true });
    }
  });
});


describe("text-only note review", () => {
  beforeEach(() => { review.mockReset(); configureWorkersSafetyAI(undefined); });
  it("does not require multimedia review for harmless text-only notes", async () => {
    review.mockRejectedValue(new Error("Temporary multimedia service outage"));
    expect(await moderate("new features", [], { requireMediaReview: false })).toMatchObject({ allowed: true, needsReview: false });
  });
  it("does not approve a photo when its reviewer is unavailable", async () => {
    review.mockRejectedValue(new Error("Temporary multimedia service outage"));
    expect(await moderate("new features", [attachment], { requireMediaReview: true })).toMatchObject({ allowed: false, needsReview: true });
  });
});

describe("free Workers AI image review fallback", () => {
  const ok = JSON.stringify({ allowed: true, severity: "none", categories: [], reason: "" });
  const bad = JSON.stringify({ allowed: false, severity: "high", categories: ["sexual"], reason: "x" });
  beforeEach(() => { review.mockReset(); review.mockRejectedValue(new Error("no key")); });
  afterEach(() => { configureWorkersSafetyAI(undefined); });
  const opts = { requireMediaReview: true, workersImageReview: true };
  it("approves a benign still image when the main reviewer is unreachable", async () => {
    const run = vi.fn().mockResolvedValue({ response: ok });
    configureWorkersSafetyAI({ run });
    expect(await moderate("Group profile picture.", [attachment], opts)).toMatchObject({ allowed: true, needsReview: false });
  });
  it("blocks when any frame is unsafe", async () => {
    const answers = [{ response: ok }, { response: bad }];
    const run = vi.fn(async (model: string) => (/gemma|scout/.test(model) ? answers.shift() : {}));
    configureWorkersSafetyAI({ run });
    const verdict = await moderate("x", [attachment, attachment], opts);
    expect(verdict.allowed).toBe(false);
    expect(verdict.needsReview).toBe(false);
  });
  it("still holds the image when the free reviewer errors, is unparseable, or one frame fails", async () => {
    configureWorkersSafetyAI({ run: vi.fn().mockRejectedValue(new Error("3036 daily limit")) });
    expect(await moderate("x", [attachment], opts)).toMatchObject({ allowed: false, needsReview: true });
    configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: "I cannot tell" }) });
    expect(await moderate("x", [attachment], opts)).toMatchObject({ allowed: false, needsReview: true });
    const frames = [{ response: ok }, {}, {}];
    configureWorkersSafetyAI({ run: vi.fn(async (model: string) => (/gemma|scout/.test(model) ? frames.shift() : {})) });
    expect(await moderate("x", [attachment, attachment], opts)).toMatchObject({ allowed: false, needsReview: true });
  });
  it("says why the free reviewer could not decide, so a failed upload can be diagnosed", async () => {
    expect((await moderate("x", [attachment], opts)).reason).toMatch(/no AI binding/);
    configureWorkersSafetyAI({ run: vi.fn().mockRejectedValue(new Error("3036 daily limit")) });
    expect((await moderate("x", [attachment], opts)).reason).toMatch(/3036 daily limit/);
    configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: "I cannot tell" }) });
    expect((await moderate("x", [attachment], opts)).reason).toMatch(/unclear answer: I cannot tell/);
  });
  it("is never used unless a feature opts in, and never for video or audio", async () => {
    const run = vi.fn().mockResolvedValue({ response: ok });
    configureWorkersSafetyAI({ run });
    expect(await moderate("x", [attachment], { requireMediaReview: true })).toMatchObject({ allowed: false, needsReview: true });
    const video: MediaInput = { kind: "video", dataUrl: "data:video/mp4;base64,AA==", filename: "a.mp4" };
    expect(await moderate("x", [video], opts)).toMatchObject({ allowed: false, needsReview: true });
    expect(run.mock.calls.filter(([model]) => /gemma|scout/.test(String(model)))).toHaveLength(0);
  });
});

describe("lighter on looks, strict on harm", () => {
  beforeEach(() => { review.mockReset(); review.mockRejectedValue(new Error("no key")); });
  afterEach(() => { configureWorkersSafetyAI(undefined); });
  const says = async (answer: unknown) => {
    configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: JSON.stringify(answer) }) });
    return moderate("x", [attachment], { requireMediaReview: true, workersImageReview: true });
  };
  it("lets a picture through when it is only dark or edgy", async () => {
    for (const answer of [
      { allowed: false, severity: "low", categories: ["violence"], reason: "Staged bloody lips" },
      { allowed: true, severity: "low", categories: ["violence"], reason: "Holding a prop gun" },
      { allowed: false, severity: "low", categories: [], reason: "Smoking" },
      { allowed: false, severity: "low", categories: ["drugs"], reason: "A blunt" },
      { allowed: true, severity: "low", categories: ["violence", "weapons"], reason: "Posing with a gun" },
      { allowed: true, severity: "low", categories: ["self_harm"], reason: "A drawing of someone crying" },
    ]) expect(await says(answer)).toMatchObject({ allowed: true, severity: "none", categories: [], needsReview: false });
  });
  it("still blocks children, sex, hate and bullying at any level, and real violence", async () => {
    for (const c of ["child_safety", "sexual", "hate", "harassment", "spam"]) for (const allowed of [true, false])
      expect((await says({ allowed, severity: "low", categories: ["violence", c], reason: "" })).allowed).toBe(false);
    for (const severity of ["high", "critical"]) expect((await says({ allowed: true, severity, categories: ["violence"], reason: "" })).allowed).toBe(false);
    expect((await says({ allowed: false, severity: "low", categories: ["self_harm"], reason: "" })).allowed).toBe(false);
    expect((await says({ allowed: false, severity: "low", categories: ["drug_sales"], reason: "" })).allowed).toBe(false);
    expect((await says({ allowed: false, severity: "low", reason: "" })).allowed).toBe(false);
  });
});

describe("the extra word check", () => {
  beforeEach(() => { review.mockReset(); review.mockRejectedValue(new Error("no key")); });
  afterEach(() => { configureWorkersSafetyAI(undefined); });
  it("doesn't hold talk about weed or guns, but holds anything serious", async () => {
    const codes = async (...categories: string[]) => { configureWorkersSafetyAI({ run: vi.fn().mockResolvedValue({ response: { safe: false, categories } }) }); return (await moderate("smoking tonight")).allowed; };
    expect(await codes("S2")).toBe(true);
    for (const c of [["S1"], ["S2", "S4"], ["S9"], ["S10"], ["S11"], []]) expect(await codes(...c)).toBe(false);
    configureWorkersSafetyAI(undefined);
    expect((await moderate("selling weed")).allowed).toBe(false);
    expect((await moderate("[SONG TITLE] Selling Dope and Selling Weed")).allowed).toBe(true);
  });
});

describe("swearing", () => {
  beforeEach(() => { review.mockReset(); review.mockRejectedValue(new Error("no key")); configureWorkersSafetyAI(undefined); });
  it("is fine in posts, names and chats, but slurs and threats aren't", async () => {
    for (const text of ["fuck it we ball", "my nigga got the fit", "i hate niggas", "[USERNAME] niggafromphilly\n[DISPLAY NAME] that nigga", "[SONG TITLE] Real Nigga"])
      expect(await moderate(text)).toMatchObject({ allowed: true, needsReview: false });
    for (const text of ["you nigger", "i hate niggers", "im going to kill you nigga"]) expect((await moderate(text)).allowed).toBe(false);
  });
});

describe("making the free allowance last", () => {
  const ok = JSON.stringify({ allowed: true, severity: "none", categories: [], reason: "" });
  const opts = { requireMediaReview: true, workersImageReview: true };
  beforeEach(() => { review.mockReset(); review.mockRejectedValue(new Error("no key")); });
  afterEach(() => { configureWorkersSafetyAI(undefined); });
  const looks = (run: ReturnType<typeof vi.fn>) => run.mock.calls.map(([m]) => String(m)).filter((m) => /gemma|scout/.test(m));
  it("asks the cheap checker first, and the other one only if it can't answer", async () => {
    const run = vi.fn().mockResolvedValue({ choices: [{ message: { content: ok } }] });
    configureWorkersSafetyAI({ run });
    expect((await moderate("", [attachment], opts)).allowed).toBe(true);
    expect(looks(run)).toEqual(["@cf/google/gemma-4-26b-a4b-it"]);
    for (const first of [() => Promise.reject(new Error("busy")), () => Promise.resolve({ response: "hmm" })]) {
      const both = vi.fn((m: string) => (m.includes("gemma") ? first() : Promise.resolve({ response: ok })));
      configureWorkersSafetyAI({ run: both });
      expect((await moderate("", [attachment], opts)).allowed).toBe(true);
      expect(looks(both)).toHaveLength(2);
    }
  });
  it("never asks a second time after a no", async () => {
    const run = vi.fn((m: string) => Promise.resolve({ response: m.includes("gemma") ? JSON.stringify({ allowed: false, severity: "high", categories: ["sexual"], reason: "" }) : ok }));
    configureWorkersSafetyAI({ run });
    expect((await moderate("", [attachment], opts)).allowed).toBe(false);
    expect(looks(run)).toHaveLength(1);
  });
  it("stops, holds the picture and says when to come back once the allowance is gone", async () => {
    const run = vi.fn().mockRejectedValue(new Error("4006: you have used up your daily free allocation of 10,000 neurons"));
    configureWorkersSafetyAI({ run });
    const verdict = await moderate("", [attachment], opts);
    expect(verdict).toMatchObject({ allowed: false, needsReview: true, severity: "none" });
    expect(looks(run)).toHaveLength(1);
    expect(couldNotCheck(verdict)).toMatch(/7 PM Eastern/);
    expect(couldNotCheck({ ...verdict, reason: "busy" })).toMatch(/try again/);
  });
});
