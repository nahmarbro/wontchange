-- Photos and videos that start out blurred, and who asked to see them without it. Runs after adults.sql and backstage.sql.
-- Additive: two tables, three functions. No post is changed.
create table if not exists public.wc102_blurred (
  post_id uuid primary key references public.posts(id) on delete cascade,
  why text not null check (why in ('revealing', 'drugs')),
  created_at timestamptz not null default now()
);
alter table public.wc102_blurred enable row level security;
revoke all on public.wc102_blurred from public, anon, authenticated;
-- Everybody's screen has to know what to cover. Only the server and staff can change it.
grant select on public.wc102_blurred to anon, authenticated;
grant all on public.wc102_blurred to service_role;
drop policy if exists wc102_blurred_read on public.wc102_blurred;
create policy wc102_blurred_read on public.wc102_blurred for select to anon, authenticated using (true);

create table if not exists public.wc102_shown (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  revealing boolean not null default false,
  drugs boolean not null default false
);
alter table public.wc102_shown enable row level security;
revoke all on public.wc102_shown from public, anon, authenticated;
grant all on public.wc102_shown to service_role;

-- What this person sees without the blur. "adult" is whether they may look at all. Nobody signed in gets null.
create or replace function public.wc102_mine() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() is not null then (select jsonb_build_object('adult', ok, 'revealing', ok and coalesce(s.revealing, false), 'drugs', ok and coalesce(s.drugs, false))
    from (select coalesce(public.wc100_state() = 'ok', false) ok) a left join public.wc102_shown s on s.user_id = auth.uid()) end;
$$;

create or replace function public.wc102_show(p_revealing boolean, p_drugs boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if coalesce(public.wc100_state(), '') <> 'ok' then raise exception 'This is only for people 18 and older'; end if;
  insert into public.wc102_shown (user_id, revealing, drugs) values (auth.uid(), coalesce(p_revealing, false), coalesce(p_drugs, false))
    on conflict (user_id) do update set revealing = excluded.revealing, drugs = excluded.drugs;
end $$;

-- Staff can blur a post the checker missed, or clear one it got wrong (p_why null).
create or replace function public.wc102_mark(p_post uuid, p_why text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid;
begin
  perform public.wc61_assert_active();
  if public.wc92_rank(auth.uid()) < 3 then raise exception 'Staff only'; end if;
  select user_id into who from public.posts where id = p_post;
  if who is null then raise exception 'That post is gone'; end if;
  if p_why is null then delete from public.wc102_blurred where post_id = p_post;
  else insert into public.wc102_blurred (post_id, why) values (p_post, p_why) on conflict (post_id) do update set why = excluded.why; end if;
  perform public.wc92_add(auth.uid(), case when p_why is null then 'unblur_post' else 'blur_post' end, who, coalesce(p_why, ''));
end $$;

revoke all on function public.wc102_mine(), public.wc102_show(boolean, boolean), public.wc102_mark(uuid, text) from public, anon;
grant execute on function public.wc102_mine(), public.wc102_show(boolean, boolean), public.wc102_mark(uuid, text) to authenticated;
