-- Fit battles: one head-to-head between two fits per UTC day. Applied to production as wc66_fit_battles.
create table if not exists public.wc66_fit_battles (
  day date primary key,
  post_a uuid not null references public.posts(id) on delete cascade,
  post_b uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (post_a <> post_b)
);
create table if not exists public.wc66_fit_battle_votes (
  day date not null references public.wc66_fit_battles(day) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  choice text not null check (choice in ('a', 'b')),
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);
alter table public.wc66_fit_battles enable row level security;
alter table public.wc66_fit_battle_votes enable row level security;
revoke all on public.wc66_fit_battles, public.wc66_fit_battle_votes from public, anon, authenticated;
grant all on public.wc66_fit_battles, public.wc66_fit_battle_votes to service_role;

-- One vote per person per battle, only on today's battle, never by one of the two fits' owners.
create or replace function public.wc66_battle_vote(p_day date, p_choice text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); b record;
begin
  perform public.wc61_assert_active();
  if p_choice not in ('a', 'b') then raise exception 'Pick one of the two fits'; end if;
  if p_day <> (now() at time zone 'utc')::date then raise exception 'This battle is over'; end if;
  select * into b from public.wc66_fit_battles where day = p_day;
  if not found then raise exception 'No battle today'; end if;
  if exists (select 1 from public.posts where id in (b.post_a, b.post_b) and user_id = me) then
    raise exception 'You can''t vote in a battle you are part of';
  end if;
  insert into public.wc66_fit_battle_votes (day, user_id, choice) values (p_day, me, p_choice) on conflict do nothing;
end $$;
revoke all on function public.wc66_battle_vote(date, text) from public, anon;
grant execute on function public.wc66_battle_vote(date, text) to authenticated;
