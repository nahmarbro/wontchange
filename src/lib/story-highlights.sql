-- Story highlights: keep favorite public stories on your profile after the 24 hours. Applied to production as wc66_story_highlights.
create table if not exists public.wc66_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 24),
  created_at timestamptz not null default now()
);
create table if not exists public.wc66_highlight_items (
  highlight_id uuid not null references public.wc66_highlights(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (highlight_id, post_id)
);
create index if not exists wc66_highlights_user_idx on public.wc66_highlights (user_id, created_at);
alter table public.wc66_highlights enable row level security;
alter table public.wc66_highlight_items enable row level security;
-- Everything is read through the server (service role); people change highlights only through the functions below.
revoke all on public.wc66_highlights, public.wc66_highlight_items from public, anon, authenticated;
grant all on public.wc66_highlights, public.wc66_highlight_items to service_role;

create or replace function public.wc66_highlight_add(p_post uuid, p_highlight uuid, p_title text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); h uuid := p_highlight; t text := btrim(coalesce(p_title, ''));
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.posts where id = p_post and user_id = me and kind = 'story' and status = 'published' and audience = 'public') then
    raise exception 'Only your own public stories can be added to a highlight';
  end if;
  if h is null then
    if char_length(t) < 1 or char_length(t) > 24 then raise exception 'Give the highlight a name (up to 24 characters)'; end if;
    if (select count(*) from public.wc66_highlights where user_id = me) >= 10 then raise exception 'You can have up to 10 highlights'; end if;
    insert into public.wc66_highlights (user_id, title) values (me, t) returning id into h;
  else
    if not exists (select 1 from public.wc66_highlights where id = h and user_id = me) then raise exception 'Highlight unavailable'; end if;
  end if;
  if (select count(*) from public.wc66_highlight_items where highlight_id = h) >= 30 then raise exception 'A highlight holds up to 30 stories'; end if;
  insert into public.wc66_highlight_items (highlight_id, post_id) values (h, p_post) on conflict do nothing;
  return h;
end $$;

create or replace function public.wc66_highlight_remove(p_highlight uuid, p_post uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc66_highlights where id = p_highlight and user_id = me) then raise exception 'Highlight unavailable'; end if;
  delete from public.wc66_highlight_items where highlight_id = p_highlight and post_id = p_post;
  if not exists (select 1 from public.wc66_highlight_items where highlight_id = p_highlight) then
    delete from public.wc66_highlights where id = p_highlight;
  end if;
end $$;

create or replace function public.wc66_highlight_delete(p_highlight uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  delete from public.wc66_highlights where id = p_highlight and user_id = auth.uid();
end $$;

revoke all on function public.wc66_highlight_add(uuid, uuid, text), public.wc66_highlight_remove(uuid, uuid), public.wc66_highlight_delete(uuid) from public, anon;
grant execute on function public.wc66_highlight_add(uuid, uuid, text), public.wc66_highlight_remove(uuid, uuid), public.wc66_highlight_delete(uuid) to authenticated;
