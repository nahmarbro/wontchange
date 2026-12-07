-- Web push: devices (subscriptions) and per-person preferences. Clients never read the subscriptions table;
-- the sending function (service role) does. Everything a person changes goes through a checked function.
create table public.wc65_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 700),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index wc65_push_subscriptions_user on public.wc65_push_subscriptions (user_id);
alter table public.wc65_push_subscriptions enable row level security;
revoke all on public.wc65_push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.wc65_push_subscriptions to service_role;

create table public.wc65_push_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  messages boolean not null default true,
  posts boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.wc65_push_prefs enable row level security;
revoke all on public.wc65_push_prefs from public, anon, authenticated;
grant select on public.wc65_push_prefs to authenticated;
grant select, insert, update, delete on public.wc65_push_prefs to service_role;
create policy wc65_push_prefs_own on public.wc65_push_prefs for select to authenticated using (user_id = auth.uid());

create or replace function public.wc65_push_subscribe(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if me is null then raise exception 'Sign in first'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 700 then raise exception 'Invalid device'; end if;
  if (select count(*) from public.wc65_push_subscriptions where user_id = me and endpoint <> p_endpoint) >= 5 then
    raise exception 'You can turn notifications on for up to 5 devices. Turn one off first.';
  end if;
  insert into public.wc65_push_subscriptions (user_id, endpoint, p256dh, auth) values (me, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $fn$;

create or replace function public.wc65_push_unsubscribe(p_endpoint text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
begin
  delete from public.wc65_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end $fn$;

create or replace function public.wc65_set_push_prefs(p_messages boolean, p_posts boolean)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $fn$
declare me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  if me is null then raise exception 'Sign in first'; end if;
  insert into public.wc65_push_prefs (user_id, messages, posts) values (me, coalesce(p_messages, true), coalesce(p_posts, true))
  on conflict (user_id) do update set messages = excluded.messages, posts = excluded.posts, updated_at = now();
end $fn$;

revoke all on function public.wc65_push_subscribe(text, text, text) from public, anon;
revoke all on function public.wc65_push_unsubscribe(text) from public, anon;
revoke all on function public.wc65_set_push_prefs(boolean, boolean) from public, anon;
grant execute on function public.wc65_push_subscribe(text, text, text) to authenticated;
grant execute on function public.wc65_push_unsubscribe(text) to authenticated;
grant execute on function public.wc65_set_push_prefs(boolean, boolean) to authenticated;
