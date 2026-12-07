-- Public staff badges: who is the owner, a co-owner (admin) or a moderator. Only user ids and a role label are returned.
create or replace function public.wc65_staff_roles()
returns table (user_id uuid, role text)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
  select u.user_id,
         case when bool_or(u.r = 'owner') then 'owner'
              when bool_or(u.r = 'admin') then 'co-owner'
              else 'moderator' end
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
