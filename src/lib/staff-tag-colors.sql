-- Staff tags: each staff member can pick the colour of their own tag. Only staff can set one, and only for themselves.
create table public.wc65_staff_tag_colors (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  updated_at timestamptz not null default now()
);
alter table public.wc65_staff_tag_colors enable row level security;
revoke all on public.wc65_staff_tag_colors from public, anon, authenticated;
grant select, insert, update, delete on public.wc65_staff_tag_colors to service_role;

drop function if exists public.wc65_staff_roles();
create function public.wc65_staff_roles()
returns table (user_id uuid, role text, color text)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
  select u.user_id,
         case when bool_or(u.r = 'owner') then 'owner'
              when bool_or(u.r = 'admin') then 'co-owner'
              else 'moderator' end,
         (select c.color from public.wc65_staff_tag_colors c where c.user_id = u.user_id)
  from (
    select r.user_id, r.role::text as r from public.wc3_roles r where r.role in ('owner', 'admin', 'moderator')
    union all
    select ur.user_id, ur.role::text from public.user_roles ur where ur.role in ('admin', 'moderator')
  ) u
  join public.profiles p on p.id = u.user_id and not p.suspended
  group by u.user_id
$fn$;
revoke all on function public.wc65_staff_roles() from public;
grant execute on function public.wc65_staff_roles() to anon, authenticated, service_role;

create or replace function public.wc65_set_staff_tag_color(p_color text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  perform public.wc61_assert_active();
  if not exists (select 1 from public.wc65_staff_roles() s where s.user_id = me) then raise exception 'Only staff have a tag'; end if;
  if p_color is null then
    delete from public.wc65_staff_tag_colors where user_id = me;
  else
    if p_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Pick a colour like #7C3AED'; end if;
    insert into public.wc65_staff_tag_colors (user_id, color) values (me, lower(p_color))
    on conflict (user_id) do update set color = excluded.color, updated_at = now();
  end if;
end
$fn$;
revoke all on function public.wc65_set_staff_tag_color(text) from public, anon;
grant execute on function public.wc65_set_staff_tag_color(text) to authenticated;
