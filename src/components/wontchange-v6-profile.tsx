import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { loadProfilePins, type PinnedPost } from './wontchange-v63-profile';
function PinMedia({ post, showProfileBackdrop }: { post: PinnedPost; showProfileBackdrop: boolean }) {
  const [index, setIndex] = useState(0);
  const url = post.urls[index];
  const transparentPhoto = showProfileBackdrop && !!url && post.mediaType !== "video";
  return <article className={`min-w-0 border border-border ${transparentPhoto ? "" : "bg-card"}`}>
    {url && (post.mediaType === 'video' ? <video src={url} controls playsInline preload="none" className="aspect-[4/5] w-full object-scale-down" /> : <img src={url} alt={post.caption || 'Pinned photo'} className="aspect-[4/5] w-full object-scale-down" />)}
    {post.urls.length > 1 && <div className="flex items-center justify-between bg-card px-2">
      <Button variant="ghost" aria-label="Previous pinned photo" disabled={index === 0} onClick={() => setIndex(i => i - 1)}>&lt;</Button>
      <span className="text-xs">{index + 1} / {post.urls.length}</span>
      <Button variant="ghost" aria-label="Next pinned photo" disabled={index === post.urls.length - 1} onClick={() => setIndex(i => i + 1)}>&gt;</Button>
    </div>}
    {post.caption && <p className="break-words bg-card p-3 text-sm">{post.caption}</p>}
  </article>;
}
export function ProfilePinBoard({ profileUserId, currentUserId, showProfileBackdrop = false }: { profileUserId: string; currentUserId: string | null; showProfileBackdrop?: boolean }) {
  const [offset, setOffset] = useState(0);
  const qc = useQueryClient();
  const pins = useQuery({ queryKey: ['wc6-pins', profileUserId, offset, currentUserId], queryFn: () => loadProfilePins(supabase, profileUserId, offset), staleTime: 0 });
  useEffect(() => {
    setOffset(0);
    const refresh = () => { void qc.invalidateQueries({ queryKey: ['wc6-pins', profileUserId] }); };
    const onChange = () => refresh();
    window.addEventListener('wc6:pins', onChange); window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('wc6:pins', onChange); window.removeEventListener('focus', refresh); };
  }, [qc, profileUserId]);
  const unpin = useMutation({ mutationFn: async (id: string) => {
    if (currentUserId !== profileUserId) throw new Error('Only your own pins can be removed.');
    const r = await (supabase as any).from('profile_pins').delete().eq('user_id', currentUserId).eq('post_id', id);
    if (r.error) throw new Error(r.error.message);
  }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ['wc6-pins', profileUserId] }); } });
  return <section aria-label="Pinned posts" className="mt-6">
    {pins.isPending ? <p>Loading pins…</p> : pins.error ? <p role="alert">{pins.error.message}</p> : !pins.data.posts.length ? <p>No public pinned posts.</p> : <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {pins.data.posts.map(post => <div key={post.id} className="min-w-0"><PinMedia post={post} showProfileBackdrop={showProfileBackdrop} />{currentUserId === profileUserId && <Button variant="ghost" disabled={unpin.isPending} onClick={() => unpin.mutate(post.id)}>Unpin</Button>}</div>)}
    </div>}
    <div className="mt-4 flex gap-2">{offset > 0 && <Button variant="ghost" onClick={() => setOffset(o => Math.max(0, o - 50))}>Previous pins</Button>}{pins.data?.more && <Button variant="outline" onClick={() => setOffset(o => o + 50)}>Next pins</Button>}</div>
    {unpin.error && <p role="alert">{unpin.error.message}</p>}
  </section>;
}
