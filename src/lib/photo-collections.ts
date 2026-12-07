import { queryOptions } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getCollectionPhotos } from "./photo-collections.functions";

export type PhotoCollection = { id: string; name: string };
const db = supabase as unknown as SupabaseClient;

export const collectionsQuery = (userId: string) => queryOptions({
  queryKey: ["photo-collections", userId],
  queryFn: async () => {
    const { data, error } = await db.from("wc_photo_collections").select("id, name").order("name");
    if (error) throw error;
    return data as PhotoCollection[];
  },
});

export const collectionPhotosQuery = (userId: string, collectionId: string) => queryOptions({
  queryKey: ["photo-collection-items", userId, collectionId],
  queryFn: () => getCollectionPhotos({ data: { collectionId } }),
});

export async function createPhotoCollection(name: string) {
  const { data, error } = await db.from("wc_photo_collections").insert({ name: name.trim() }).select("id, name").single();
  if (error) throw error;
  return data as PhotoCollection;
}

export async function setCollectionPhoto(collectionId: string, postId: string, saved: boolean) {
  const table = db.from("wc_photo_collection_items");
  const { error } = saved
    ? await table.upsert({ collection_id: collectionId, post_id: postId }, { ignoreDuplicates: true })
    : await table.delete().eq("collection_id", collectionId).eq("post_id", postId);
  if (error) throw error;
}

export async function deletePhotoCollection(collectionId: string) {
  const { error } = await db.from("wc_photo_collections").delete().eq("id", collectionId);
  if (error) throw error;
}
