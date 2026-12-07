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
