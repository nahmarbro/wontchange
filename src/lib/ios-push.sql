-- Alerts for the iPhone app. Runs after push-notifications.sql. Additive: one table, three functions.
-- Nobody can read a phone's address back, only the sending function can. Same rules as wc65_push_subscriptions.
create table if not exists public.wc101_phones (
  token text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists wc101_phones_user on public.wc101_phones (user_id);
alter table public.wc101_phones enable row level security;
revoke all on public.wc101_phones from public, anon, authenticated;
grant select, insert, update, delete on public.wc101_phones to service_role;

-- A phone belongs to whoever turned alerts on last, so a second account on it takes over.
create or replace function public.wc101_phone_on(p_token text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if me is null then raise exception 'Sign in first'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64,200}$' then raise exception 'Invalid device'; end if;
  if (select count(*) from public.wc101_phones where user_id = me and token <> p_token) >= 5 then raise exception 'You can turn notifications on for up to 5 phones. Turn one off first.'; end if;
  insert into public.wc101_phones (token, user_id) values (p_token, me) on conflict (token) do update set user_id = excluded.user_id;
end $$;

create or replace function public.wc101_phone_off(p_token text) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.wc101_phones where token = p_token and user_id = auth.uid();
$$;

create or replace function public.wc101_phone_is_on(p_token text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc101_phones where token = p_token and user_id = auth.uid());
$$;

revoke all on function public.wc101_phone_on(text), public.wc101_phone_off(text), public.wc101_phone_is_on(text) from public, anon;
grant execute on function public.wc101_phone_on(text), public.wc101_phone_off(text), public.wc101_phone_is_on(text) to authenticated;
