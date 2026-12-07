import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@lovable.dev/ai-gateway", () => ({
  streamChatCompletion: vi.fn(),
  GatewayError: class GatewayError extends Error {},
}));
import { streamChatCompletion } from "@lovable.dev/ai-gateway";
import { moderate, type MediaInput } from "../lib/moderation.server";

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
