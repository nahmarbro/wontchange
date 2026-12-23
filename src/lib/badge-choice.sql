-- Staff and members with their own verification logo can switch back to the basic one, and back again, without losing it.
alter table public.wc63_verification_badges add column if not exists hidden boolean not null default false;
-- Staff who only have a badge symbol have no picture, but can still pick the basic one.
alter table public.wc63_verification_badges alter column storage_path drop not null;

-- Picking a new logo for yourself turns it on.
create or replace function public.wc77_new_logo() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.storage_path is distinct from old.storage_path and new.updated_by = new.user_id then new.hidden := false; end if;
  return new;
end $$;
drop trigger if exists wc77_new_logo on public.wc63_verification_badges;
create trigger wc77_new_logo before update on public.wc63_verification_badges for each row execute function public.wc77_new_logo();

-- 'own', 'basic', or nothing when there's no choice to make.
create or replace function public.wc77_my_badge() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when b.storage_path is null and not exists (select 1 from public.wc5_staff_styles s where s.user_id = p.id) then null
    when b.hidden then 'basic' else 'own' end
  from public.profiles p left join public.wc63_verification_badges b on b.user_id = p.id
  where p.id = auth.uid() and p.verified and not p.suspended;
$$;

create or replace function public.wc77_use_my_badge(p_own boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if public.wc77_my_badge() is null then raise exception 'You don''t have your own verification logo yet'; end if;
  insert into public.wc63_verification_badges (user_id, updated_by, hidden) values (auth.uid(), auth.uid(), not coalesce(p_own, true))
    on conflict (user_id) do update set hidden = excluded.hidden;
end $$;

revoke all on function public.wc77_new_logo(), public.wc77_my_badge(), public.wc77_use_my_badge(boolean) from public, anon, authenticated;
grant execute on function public.wc77_my_badge(), public.wc77_use_my_badge(boolean) to authenticated;
