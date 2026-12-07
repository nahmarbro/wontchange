import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PostCard } from "@/components/PostCard";
import {
  collectionPhotosQuery,
  collectionsQuery,
  createPhotoCollection,
  deletePhotoCollection,
  setCollectionPhoto,
} from "@/lib/photo-collections";

export function ExploreCollections({
  userId, selectedId, onSelect,
}: {
  userId: string;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const collections = useQuery(collectionsQuery(userId));
  const photos = useQuery({ ...collectionPhotosQuery(userId, selectedId), enabled: Boolean(selectedId) });
  const current = collections.data?.find((collection) => collection.id === selectedId);
  const create = useMutation({
    mutationFn: createPhotoCollection,
    onSuccess: (collection) => {
      setName("");
      onSelect(collection.id);
      void qc.invalidateQueries({ queryKey: ["photo-collections", userId] });
    },
  });
  const removeCollection = useMutation({
    mutationFn: deletePhotoCollection,
    onSuccess: () => {
      onSelect("");
      void qc.invalidateQueries({ queryKey: ["photo-collections", userId] });
    },
  });
  const removePhoto = useMutation({
    mutationFn: (postId: string) => setCollectionPhoto(selectedId, postId, false),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["photo-collection-items", userId, selectedId] }),
  });

  function addCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() && !create.isPending) create.mutate(name);
  }

  return (
    <section aria-labelledby="photo-collections" className="mt-8 space-y-3 rounded-3xl border border-white/20 bg-white/5 p-4 text-white backdrop-blur-md">
      <h2 id="photo-collections" className="font-display font-bold">MY PHOTO COLLECTIONS</h2>
      {collections.isError ? <p role="alert" className="text-sm">Collections are unavailable right now.</p> : (
        <>
          <form className="flex flex-wrap gap-2" onSubmit={addCollection}>
            <input
              aria-label="Collection name"
              placeholder="Name a collection"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 flex-1 rounded-full border border-white/30 bg-black/60 px-4 py-2 text-sm text-white placeholder:text-white/70"
            />
            <Button type="submit" variant="outline" disabled={!name.trim() || create.isPending}>Create</Button>
          </form>
          {create.isError && <p role="alert" className="text-sm">Could not create this collection. Try a unique name.</p>}
          {!!collections.data?.length && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="collection-picker" className="text-sm">Open collection</label>
              <select
                id="collection-picker"
                className="max-w-full rounded-full border border-white/30 bg-black/60 px-3 py-2 text-sm text-white"
                value={selectedId}
                onChange={(event) => onSelect(event.target.value)}
              >
                <option value="">Select a collection</option>
                {collections.data.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
              </select>
              {current && (
                <Button type="button" variant="ghost" disabled={removeCollection.isPending} onClick={() => {
                  if (window.confirm(`Delete the collection “${current.name}”?`)) removeCollection.mutate(current.id);
                }}>Delete collection</Button>
              )}
            </div>
          )}
          {removeCollection.isError && <p role="alert" className="text-sm">Could not delete this collection.</p>}
        </>
      )}
      {selectedId && photos.isPending && <p className="text-sm">Loading photos…</p>}
      {photos.isError && <p role="alert" className="text-sm">Could not load this collection.</p>}
      {photos.data?.length === 0 && <p className="text-sm text-white/70">Save photos here from Explore.</p>}
      {removePhoto.isError && <p role="alert" className="text-sm">Could not remove this photo.</p>}
      {!!photos.data?.length && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {photos.data.map((post) => <div key={post.id}>
            <PostCard post={post} />
            <Button type="button" variant="ghost" disabled={removePhoto.isPending} onClick={() => removePhoto.mutate(post.id)}>Remove from collection</Button>
          </div>)}
        </div>
      )}
    </section>
  );
}

export function SaveExplorePhoto({ userId, collectionId, postId }: { userId: string; collectionId: string; postId: string }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () => setCollectionPhoto(collectionId, postId, true),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["photo-collection-items", userId, collectionId] }),
  });
  return (
    <div className="mt-1">
      <Button type="button" variant="outline" disabled={save.isPending || save.isSuccess} onClick={() => save.mutate()}>
        {save.isSuccess ? "Saved" : "Save to collection"}
      </Button>
      {save.isError && <p role="alert" className="mt-1 text-xs">Could not save this photo.</p>}
    </div>
  );
}
