-- Applying for the check mark on public/verify.html, which works without signing in. Runs after backstage.sql.
-- Applying only asks. The mark itself is given by staff in wc94_answer(), to the account named in the application.
create table if not exists public.wc94_applications (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),   -- only the person who applied has it, to see their answer
  user_id uuid not null references public.profiles(id) on delete cascade,
  standing text not null check (standing in ('creator', 'artist', 'model', 'brand', 'community', 'other')),
  reason text not null check (char_length(reason) between 40 and 1000),
  link text not null default '' check (link = '' or (char_length(link) <= 300 and link ~* '^https?://[^[:space:]]+$')),
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'declined')),
  note text not null default '' check (char_length(note) <= 300),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists wc94_applications_state on public.wc94_applications (state, created_at);
create index if not exists wc94_applications_user on public.wc94_applications (user_id);
create index if not exists wc94_applications_by on public.wc94_applications (decided_by);
alter table public.wc94_applications enable row level security;
revoke all on public.wc94_applications from public, anon, authenticated;
grant all on public.wc94_applications to service_role;

create or replace function public.wc94_apply(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare who public.profiles; name text := lower(ltrim(btrim(coalesce(p->>'username', '')), '@')); why text := btrim(coalesce(p->>'reason', '')); url text := btrim(coalesce(p->>'link', '')); mine uuid;
begin
  -- One at a time, so the limits below can't be raced.
  perform pg_advisory_xact_lock(hashtext('wc94_apply'));
  select * into who from public.profiles where lower(username) = name and not suspended;
  if not found then raise exception 'No Wontchange account has that username. Check the spelling, or join first.'; end if;
  if who.verified then raise exception 'That account is already verified.'; end if;
  if coalesce(p->>'standing', '') not in ('creator', 'artist', 'model', 'brand', 'community', 'other') then raise exception 'Pick what describes you best.'; end if;
  if char_length(why) < 40 then raise exception 'Tell us a little more about why you deserve it.'; end if;
  if char_length(why) > 1000 then raise exception 'Keep your reason to 1,000 characters.'; end if;
  if url <> '' and (char_length(url) > 300 or url !~* '^https?://[^[:space:]]+$') then raise exception 'That link doesn''t look right.'; end if;
  -- Nobody proves the account is theirs, so one stranger applying can't lock the real person out.
  if (select count(*) from public.wc94_applications where user_id = who.id and state = 'waiting') >= 3 then raise exception 'That account already has applications waiting for an answer.'; end if;
  if (select count(*) from public.wc94_applications where created_at > now() - interval '1 day') >= 300 then raise exception 'We got a lot of applications today. Try again tomorrow.'; end if;
  insert into public.wc94_applications (user_id, standing, reason, link) values (who.id, p->>'standing', why, url) returning token into mine;
  return mine;
end $$;

-- Null when there is no such application. Getting verified any other way counts as a yes.
create or replace function public.wc94_status(p_token uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('username', u.username, 'state', case when u.verified then 'approved' when a.state = 'approved' then 'declined' else a.state end, 'note', case when a.state = 'declined' and not u.verified then a.note else '' end, 'at', a.created_at)
  from public.wc94_applications a join public.profiles u on u.id = a.user_id where a.token = p_token;
$$;

-- Everything waiting, oldest first. Null for anybody who isn't staff.
create or replace function public.wc94_queue() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.wc92_rank(auth.uid()) >= 3 then coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', u.id, 'username', u.username, 'standing', a.standing, 'reason', a.reason, 'link', a.link, 'at', a.created_at) order by a.created_at)
    from public.wc94_applications a join public.profiles u on u.id = a.user_id where a.state = 'waiting' and not u.verified and not u.suspended), '[]'::jsonb) end;
$$;

create or replace function public.wc94_answer(p_id uuid, p_yes boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); a public.wc94_applications;
begin
  perform public.wc61_assert_active();
  if public.wc92_rank(me) < 3 then raise exception 'Staff only'; end if;
  if p_yes is null then raise exception 'Pick yes or no'; end if;
  select * into a from public.wc94_applications where id = p_id for update;
  if not found or a.state <> 'waiting' then raise exception 'Somebody already answered this one'; end if;
  if a.user_id = me then raise exception 'Somebody else has to answer yours'; end if;
  update public.wc94_applications set state = case when p_yes then 'approved' else 'declined' end, note = left(btrim(coalesce(p_note, '')), 300), decided_by = me, decided_at = now() where id = p_id;
  if p_yes then update public.profiles set verified = true where id = a.user_id; end if;
  perform public.wc92_add(me, case when p_yes then 'verify' else 'verify_no' end, a.user_id, '');
end $$;

revoke all on function public.wc94_apply(jsonb), public.wc94_status(uuid), public.wc94_queue(), public.wc94_answer(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.wc94_apply(jsonb), public.wc94_status(uuid) to anon, authenticated, service_role;
grant execute on function public.wc94_queue(), public.wc94_answer(uuid, boolean, text) to authenticated, service_role;
