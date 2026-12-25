import { useEffect, useState } from 'react';
import type { StaffAppearanceRow } from './wontchange-v5-staff';
import { appearanceIssue } from './wontchange-v5-staff';
export function usePersonalAppearance(client: any, userId: string | null) {
  const [row, setRow] = useState<StaffAppearanceRow | null>(null);
  useEffect(() => {
    let active = true; setRow(null);
    const load = async () => {
      if (!userId) return;
      const r = await client.from('wc5_staff_appearance').select('user_id,scheme_id,background,foreground,card,accent').eq('user_id', userId).maybeSingle();
      if (active) setRow(!r.error && r.data && !appearanceIssue(r.data) ? r.data : null);
    };
    void load(); window.addEventListener('wc5:appearance-changed', load);
    return () => { active = false; window.removeEventListener('wc5:appearance-changed', load); };
  }, [client, userId]);
  return row;
}
export type PinnedPost = { id: string; caption: string; mediaType: 'image' | 'video'; urls: string[]; blur?: 'revealing' | 'drugs' | null };
export async function loadProfilePins(client: any, userId: string, offset: number): Promise<{ posts: PinnedPost[]; more: boolean }> {
  const pins = await client.from('profile_pins').select('post_id').eq('user_id', userId).order('created_at', { ascending: false }).range(offset, offset + 49);
  if (pins.error) throw new Error(pins.error.message);
  const ids: string[] = (pins.data ?? []).map((row: { post_id: string }) => String(row.post_id));
  if (!ids.length) return { posts: [], more: false };
  const rows = await client.from('posts').select('id,caption,media_path,media_type').in('id', ids).eq('status', 'published').eq('kind', 'post');
  if (rows.error) throw new Error(rows.error.message);
  const extra = await client.from('wc62_post_media').select('post_id,storage_path,position').in('post_id', ids).order('position');
  if (extra.error) throw new Error(extra.error.message);
  const covers = await client.from('wc102_blurred').select('post_id,why').in('post_id', ids);
  // Not knowing means covering it.
  const blurOf = (id: string): 'revealing' | 'drugs' | null => (covers.error ? 'revealing' : (covers.data ?? []).find((x: any) => String(x.post_id) === id)?.why ?? null);
  const posts: PinnedPost[] = await Promise.all((rows.data ?? []).map(async (post: any) => {
    const paths = [post.media_path, ...(extra.data ?? []).filter((x: any) => String(x.post_id) === String(post.id)).map((x: any) => x.storage_path)].filter(Boolean);
    const urls = await Promise.all(paths.map(async (path: string) => {
      const signed = await client.storage.from('media').createSignedUrl(path, 3600);
      if (signed.error) throw new Error(signed.error.message);
      return signed.data?.signedUrl ?? '';
    }));
    return { id: String(post.id), caption: String(post.caption ?? ''), mediaType: post.media_type === 'video' ? 'video' as const : 'image' as const, urls: urls.filter(Boolean), blur: blurOf(String(post.id)) };
  }));
  return { posts: ids.flatMap(id => { const post = posts.find(p => p.id === id); return post ? [post] : []; }), more: ids.length === 50 };
}
