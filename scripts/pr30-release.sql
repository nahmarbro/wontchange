-- Wontchange PR #30 release rehearsal. Apply only to a disposable database first.
-- Requires existing Notes, profiles, posts, carousel and pin schema.
-- Production execution is a separate release action.
BEGIN;
-- notes-music.sql
-- Review and test on an isolated Supabase database after notes-storage.sql.
-- Keep the media private. The signed-link server function rechecks visibility.
alter table public.wc_inbox_notes
  add column if not exists music_path text;

-- notes-photo.sql
-- Review and test in an isolated Supabase project after notes-storage.sql.
alter table public.wc_inbox_notes add column if not exists photo_path text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('note-photos', 'note-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

-- Only immutable uploads in the member's own directory. Reads go through the
-- authenticated Notes handlers after audience, blocking and expiry checks.
create policy note_photo_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'note-photos'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
);

-- photo-collections.sql
-- Review and apply to an isolated Supabase database before deployment.
create table public.wc_photo_collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index wc_photo_collection_owner_name
  on public.wc_photo_collections (owner_id, lower(btrim(name)));
create table public.wc_photo_collection_items (
  collection_id uuid not null references public.wc_photo_collections(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_id, post_id)
);
alter table public.wc_photo_collections enable row level security;
alter table public.wc_photo_collection_items enable row level security;
revoke all on public.wc_photo_collections, public.wc_photo_collection_items from public, anon, authenticated;
grant select, delete on public.wc_photo_collections to authenticated;
grant insert (name), update (name) on public.wc_photo_collections to authenticated;
grant select, delete on public.wc_photo_collection_items to authenticated;
grant insert (collection_id, post_id) on public.wc_photo_collection_items to authenticated;

create policy collections_select on public.wc_photo_collections for select to authenticated
  using (owner_id = (select auth.uid()));
create policy collections_insert on public.wc_photo_collections for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy collections_update on public.wc_photo_collections for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy collections_delete on public.wc_photo_collections for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy collection_items_select on public.wc_photo_collection_items for select to authenticated
  using (
    exists (select 1 from public.wc_photo_collections c where c.id = collection_id and c.owner_id = (select auth.uid()))
    and exists (select 1 from public.posts p join public.profiles a on a.id = p.user_id
      where p.id = post_id and p.kind = 'post' and p.media_type = 'image'
        and p.status = 'published' and p.media_path is not null and not a.suspended
        and not public.wc3_are_blocked((select auth.uid()), p.user_id))
  );
create policy collection_items_insert on public.wc_photo_collection_items for insert to authenticated
  with check (
    exists (select 1 from public.wc_photo_collections c where c.id = collection_id and c.owner_id = (select auth.uid()))
    and exists (select 1 from public.posts p join public.profiles a on a.id = p.user_id
      where p.id = post_id and p.kind = 'post' and p.media_type = 'image'
        and p.status = 'published' and p.media_path is not null and not a.suspended
        and not public.wc3_are_blocked((select auth.uid()), p.user_id))
  );
create policy collection_items_delete on public.wc_photo_collection_items for delete to authenticated
  using (exists (select 1 from public.wc_photo_collections c where c.id = collection_id and c.owner_id = (select auth.uid())));

-- profile-pin-privacy.sql
-- Review and apply in an isolated Supabase environment before release.
-- A restrictive policy intersects the older permissive rules for pin reads.
drop policy if exists wc_pin_visibility_guard on public.profile_pins;
create policy wc_pin_visibility_guard on public.profile_pins
as restrictive for select to anon, authenticated
using (
  public.wc6_pin_visible(user_id)
  and (
    (select auth.uid()) is null
    or (select auth.uid()) = user_id
    or not public.wc3_are_blocked((select auth.uid()), user_id)
  )
);

-- carousel-publication.sql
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
COMMIT;
