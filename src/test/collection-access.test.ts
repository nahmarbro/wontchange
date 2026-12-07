import { expect, it, vi } from "vitest";
import { getCollectionPhotos } from "@/lib/photo-collections.functions";

const { toFeedPosts } = vi.hoisted(() => ({ toFeedPosts: vi.fn(async (rows) => rows) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/posts.server", () => ({ POST_SELECT: "id, caption", toFeedPosts }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));

it("passes only photos visible to the signed-in client to the media signer", async () => {
  const collectionId = "10000000-0000-4000-8000-000000000001";
  const photo = { id: "photo-1", caption: "Photo" };
  const result = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [{ post: photo }, { post: null }] }),
  };
  const from = vi.fn().mockReturnValue(result);
  const load = getCollectionPhotos as unknown as (args: {
    data: { collectionId: string };
    context: { supabase: { from: typeof from } };
  }) => Promise<unknown>;
  const request = { data: { collectionId }, context: { supabase: { from } } };

  await expect(load(request)).resolves.toEqual([photo]);
  expect(from).toHaveBeenCalledWith("wc_photo_collection_items");
  expect(result.eq).toHaveBeenCalledWith("collection_id", collectionId);
  expect(toFeedPosts).toHaveBeenCalledWith([photo]);

  toFeedPosts.mockClear();
  result.limit.mockResolvedValueOnce({ data: null, error: { message: "Access denied" } });
  await expect(load(request)).rejects.toThrow("Could not load this collection.");
  expect(toFeedPosts).not.toHaveBeenCalled();
});
