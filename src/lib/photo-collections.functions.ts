import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getCollectionPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ collectionId: z.uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    // The authenticated client applies collection ownership and current post visibility policies.
    const client = context.supabase as unknown as SupabaseClient;
    const { POST_SELECT, toFeedPosts } = await import("./posts.server");
    const result = await client.from("wc_photo_collection_items")
      .select(`post:posts!inner(${POST_SELECT})`)
      .eq("collection_id", data.collectionId)
      .order("created_at", { ascending: false })
      .limit(60);
    if (result.error) throw new Error("Could not load this collection.");
    return toFeedPosts(result.data.flatMap(({ post }) => post ? [post] : []));
  });
