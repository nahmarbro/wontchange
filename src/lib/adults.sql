-- Wontchange is for people 18 and older. Everybody enters their birth date once. Runs after co-owner.sql.
-- The birth date itself is never kept, only the answer. Additive: one table, two functions, no existing row changed.
create table if not exists public.wc100_ages (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  adult boolean not null,
  answered_at timestamptz not null default now()
);
alter table public.wc100_ages enable row level security;
revoke all on public.wc100_ages from public, anon, authenticated;
grant all on public.wc100_ages to service_role;

-- 'ok', 'ask' or 'under'. When staff unpause somebody who mistyped, they're asked again.
create or replace function public.wc100_state() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when a.adult then 'ok' when a.adult is false and p.suspended then 'under' else 'ask' end
  from public.profiles p left join public.wc100_ages a on a.user_id = p.id where p.id = auth.uid();
$$;

-- Under 18 pauses the account, which every other rule in the app already respects.
create or replace function public.wc100_answer(p_born date) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); grown boolean; now_state text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  perform 1 from public.profiles where id = me for update;
  now_state := public.wc100_state();
  if now_state is null then raise exception 'Your profile isn''t ready yet. Try again in a moment'; end if;
  if now_state <> 'ask' then return now_state; end if;
  if p_born is null or p_born > current_date or p_born < current_date - interval '120 years' then raise exception 'Enter your real birth date'; end if;
  grown := p_born <= (current_date - interval '18 years')::date;
  -- A typo by the owner would pause the account that runs the app.
  if not grown and public.wc82_is_top(me) then raise exception 'Check that date. The owner''s account has to be 18 or older'; end if;
  insert into public.wc100_ages (user_id, adult) values (me, grown)
    on conflict (user_id) do update set adult = excluded.adult, answered_at = now();
  if not grown then update public.profiles set suspended = true where id = me; end if;
  return case when grown then 'ok' else 'under' end;
end $$;

revoke all on function public.wc100_state(), public.wc100_answer(date) from public, anon;
grant execute on function public.wc100_state(), public.wc100_answer(date) to authenticated;
