import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { BlurCover } from '@/components/BlurCover';
import { Button } from '@/components/ui/button';
import { loadProfilePins, type PinnedPost } from './wontchange-v63-profile';
function PinMedia({ post, showProfileBackdrop }: { post: PinnedPost; showProfileBackdrop: boolean }) {
  const [index, setIndex] = useState(0);
  const url = post.urls[index];
  const transparentPhoto = showProfileBackdrop && !!url && post.mediaType !== "video";
  const from = useRef<{ x: number; y: number } | null>(null);
  const total = post.urls.length;
  const go = (by: number) => setIndex(i => (i + by + total) % total);
  const arrow = 'absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-lg text-white hover:bg-black/80';
  return <article className={`min-w-0 overflow-hidden rounded-2xl border border-border ${transparentPhoto ? "" : "bg-card"}`}>
    {url && <BlurCover post={{ blur: post.blur, media_type: post.mediaType }}><div className={`relative ${total > 1 ? 'touch-pan-y' : ''}`}
      onTouchStart={e => { from.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; }}
      onTouchEnd={e => {
        const start = from.current, end = e.changedTouches[0]; from.current = null;
        if (!start || !end || total < 2) return;
        const dx = end.clientX - start.x;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(end.clientY - start.y) * 1.5) go(dx < 0 ? 1 : -1);
      }}>
      {post.mediaType === 'video' ? <video src={url} controls playsInline preload="none" className="h-auto max-h-[75dvh] w-full object-contain" /> : <img src={url} alt={post.caption || 'Pinned photo'} loading="lazy" className="h-auto max-h-[75dvh] w-full object-contain" />}
      {total > 1 && <>
        <button type="button" aria-label="Previous pinned photo" onClick={() => go(-1)} className={`left-2 ${arrow}`}>‹</button>
        <button type="button" aria-label="Next pinned photo" onClick={() => go(1)} className={`right-2 ${arrow}`}>›</button>
        <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-xs font-bold text-white">{index + 1} / {total}</span>
      </>}
    </div></BlurCover>}
    {post.caption && <p className="break-words bg-card p-4 text-sm">{post.caption}</p>}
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
    {pins.isPending ? <p>Loading pins…</p> : pins.error ? <p role="alert">{pins.error.message}</p> : !pins.data.posts.length ? <p>No public pinned posts.</p> : <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
      {pins.data.posts.map(post => <div key={post.id} className="mb-4 min-w-0 break-inside-avoid"><PinMedia post={post} showProfileBackdrop={showProfileBackdrop} />{currentUserId === profileUserId && <Button variant="ghost" disabled={unpin.isPending} onClick={() => unpin.mutate(post.id)}>Unpin</Button>}</div>)}
    </div>}
    <div className="mt-4 flex gap-2">{offset > 0 && <Button variant="ghost" onClick={() => setOffset(o => Math.max(0, o - 50))}>Previous pins</Button>}{pins.data?.more && <Button variant="outline" onClick={() => setOffset(o => o + 50)}>Next pins</Button>}</div>
    {unpin.error && <p role="alert">{unpin.error.message}</p>}
  </section>;
}
