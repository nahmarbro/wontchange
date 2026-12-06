-- Review and test on a Supabase preview before release. Deploy the composer and
-- this SQL together so the old client cannot write carousel rows directly.
create or replace function public.wc_publish_carousel(p_post jsonb, p_photos text[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  post_row public.posts;
begin
  if coalesce(cardinality(p_photos), 0) not between 1 and 9
    or coalesce(p_post->>'media_type', '') <> 'image'
    or coalesce(p_post->>'status', '') not in ('published','pending','removed')
    or coalesce(p_post->>'kind', '') not in ('post','story')
    or coalesce(p_post->>'user_id','') = ''
    or coalesce(p_post->>'media_path','') not like (p_post->>'user_id') || '/%'
    or exists (select 1 from unnest(p_photos) as photo where photo is null or photo not like (p_post->>'user_id') || '/%')
  then
    raise exception 'Invalid carousel';
  end if;

  insert into public.posts (user_id, kind, caption, media_path, media_type, music_path, music_title, hashtags, status, moderation_note, expires_at)
  select p.user_id, p.kind, p.caption, p.media_path, p.media_type, p.music_path, p.music_title, p.hashtags, p.status, p.moderation_note, p.expires_at
  from jsonb_populate_record(null::public.posts, p_post) p
  returning * into post_row;

  if post_row.status <> 'removed' then
    insert into public.wc62_post_media (post_id, storage_path, position)
    select post_row.id, path, position::integer
    from unnest(p_photos) with ordinality as photos(path, position);
  end if;

  return post_row.id;
end;
$$;

revoke all on function public.wc_publish_carousel(jsonb,text[]) from public, anon, authenticated;
grant execute on function public.wc_publish_carousel(jsonb,text[]) to service_role;
revoke insert, update on public.wc62_post_media from anon, authenticated;
