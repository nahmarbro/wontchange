-- Things to do in a live: polls, quick games, fit checks, a pinned message, slow chat, and "went live" notifications.
-- wc70_beat() and wc70_say() in live.sql use what is here, so apply this file right after live.sql.
create table if not exists public.wc71_votes (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  started_by uuid not null references public.profiles(id) on delete cascade, -- in a fit check, the person being rated
  kind text not null check (kind in ('poll', 'fit')),
  question text not null check (char_length(btrim(question)) between 1 and 100),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4),
  created_at timestamptz not null default now(),
  ends_at timestamptz not null
);
create index if not exists wc71_votes_live on public.wc71_votes (live_id, created_at desc);
create index if not exists wc71_votes_by on public.wc71_votes (started_by);
create table if not exists public.wc71_ballots (
  id uuid primary key default gen_random_uuid(),
  vote_id uuid not null references public.wc71_votes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  choice int not null check (choice between 0 and 3),
  unique (vote_id, user_id)
);
create index if not exists wc71_ballots_user on public.wc71_ballots (user_id);
alter table public.wc70_lives
  add column if not exists allow_sounds boolean not null default true, -- the soundboard, for everyone but the host
  add column if not exists slow_seconds int not null default 0 check (slow_seconds between 0 and 60),
  add column if not exists pinned_chat uuid references public.wc70_chat(id) on delete set null;

-- The color of your glow when you talk. No row means white.
create table if not exists public.wc71_glow (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  color text not null check (color ~ '^#[0-9a-f]{6}$')
);

-- Everything extra the live screen needs. Part of wc70_beat(), which has already checked that this person may watch.
-- Results stay up for 12 seconds after a vote closes. Nobody can see who picked what.
alter table public.wc70_lives add column if not exists movie_night boolean not null default false;

create or replace function public.wc71_extras(p_user uuid, p_live uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'slow', l.slow_seconds, 'sounds', l.allow_sounds, 'movie', l.movie_night,
    'glow', (select jsonb_object_agg(g.user_id, g.color) from public.wc70_people x join public.wc71_glow g on g.user_id = x.user_id where x.live_id = l.id and x.role = 'stage'),
    -- Who invited you up, while you can still go.
    'up', case when public.wc72_may_step_up(p_user, l.id) and not exists (select 1 from public.wc70_people x where x.live_id = l.id and x.user_id = p_user and x.role = 'stage')
      then coalesce((select b.username from public.wc72_invites i join public.profiles b on b.id = i.by_id where i.live_id = l.id and i.user_id = p_user and i.status = 'yes'), (select h.username from public.profiles h where h.id = l.host_id)) end,
    'back', (select x.was_up from public.wc70_people x where x.live_id = l.id and x.user_id = p_user),
    -- The owner is in here. Shown to everybody.
    'boss', (select b.username from public.wc70_people x join public.profiles b on b.id = x.user_id where x.live_id = l.id and x.user_id <> l.host_id and x.role <> 'removed' and x.beat_at > now() - interval '15 seconds' and public.wc70_is_owner(x.user_id) limit 1),
    'invites', case when l.host_id = p_user or public.wc70_is_owner(p_user) then coalesce((select jsonb_agg(jsonb_build_object('user_id', i.user_id, 'username', u.username, 'avatar_url', u.avatar_url, 'by', b.username) order by i.created_at)
      from public.wc72_invites i join public.profiles u on u.id = i.user_id and not u.suspended join public.profiles b on b.id = i.by_id where i.live_id = l.id and i.status = 'wait' and not public.wc67_blocked(p_user, i.user_id)), '[]'::jsonb) end,
    'pinned', (select jsonb_build_object('id', c.id, 'username', u.username, 'body', c.body) from public.wc70_chat c join public.profiles u on u.id = c.user_id and not u.suspended
      where c.id = l.pinned_chat and not public.wc67_blocked(p_user, c.user_id)),
    'vote', (select jsonb_build_object('id', v.id, 'kind', v.kind, 'question', v.question, 'options', v.options, 'by', v.started_by, 'username', u.username,
        'open', v.ends_at > now(), 'seconds', greatest(0, ceil(extract(epoch from v.ends_at - now())))::int,
        'mine', (select b.choice from public.wc71_ballots b where b.vote_id = v.id and b.user_id = p_user),
        'counts', (select jsonb_agg((select count(*) from public.wc71_ballots b where b.vote_id = v.id and b.choice = i) order by i) from generate_series(0, jsonb_array_length(v.options) - 1) i))
      from public.wc71_votes v join public.profiles u on u.id = v.started_by
      where v.live_id = l.id and v.ends_at > now() - interval '12 seconds' order by v.created_at desc limit 1))
  from public.wc70_lives l where l.id = p_live;
$$;

-- Hosts can ask anything. A fit check can only be started by the person who wants to be rated.
create or replace function public.wc71_start_vote(p_user uuid, p_live uuid, p_kind text, p_question text, p_options jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.wc70_lives; vid uuid;
begin
  perform public.wc67_assert_user(p_user);
  select * into l from public.wc70_lives where id = p_live and ended_at is null for update;
  if not found or not public.wc70_can_talk(p_user, p_live) then raise exception 'This live is over'; end if;
  if p_kind = 'fit' then
    if not exists (select 1 from public.wc70_people where live_id = p_live and user_id = p_user and role = 'stage') then raise exception 'Join the live first to get your fit rated'; end if;
  elsif l.host_id <> p_user and not public.wc70_is_owner(p_user) then raise exception 'Only the host can do that'; end if;
  if exists (select 1 from public.wc71_votes where live_id = p_live and ends_at > now()) then raise exception 'Finish the vote that''s on first'; end if;
  if (select count(*) from public.wc71_votes where live_id = p_live and created_at > now() - interval '10 minutes') >= 30 then raise exception 'That''s a lot of votes. Take a short break'; end if;
  insert into public.wc71_votes (live_id, started_by, kind, question, options, ends_at)
    values (p_live, p_user, p_kind, btrim(p_question), p_options, now() + case when p_kind = 'fit' then interval '60 seconds' else interval '5 minutes' end) returning id into vid;
  return vid;
end $$;

create or replace function public.wc71_vote(p_vote uuid, p_choice int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.wc71_votes; me uuid := auth.uid();
begin
  perform public.wc61_assert_active();
  select * into v from public.wc71_votes where id = p_vote;
  if not found or not public.wc70_can_watch(me, v.live_id) then raise exception 'You can''t vote in this one'; end if;
  if v.ends_at <= now() then raise exception 'Voting is closed'; end if;
  if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(v.options) then raise exception 'Pick one of the answers'; end if;
  if v.kind = 'fit' and (v.started_by = me or public.wc67_blocked(me, v.started_by)) then raise exception 'You can''t vote on this fit'; end if;
  insert into public.wc71_ballots (vote_id, user_id, choice) values (p_vote, me, p_choice) on conflict (vote_id, user_id) do update set choice = excluded.choice;
end $$;

create or replace function public.wc71_end_vote(p_vote uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc71_votes v set ends_at = least(v.ends_at, now()) from public.wc70_lives l
    where v.id = p_vote and l.id = v.live_id and (v.started_by = auth.uid() or l.host_id = auth.uid() or public.wc70_is_owner(auth.uid()));
  if not found then raise exception 'Only the host can do that'; end if;
end $$;

-- Pins a message that's already in the chat, so it has been through the safety check. Null takes the pin away.
create or replace function public.wc71_pin(p_live uuid, p_chat uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if p_chat is not null and not exists (select 1 from public.wc70_chat where id = p_chat and live_id = p_live) then raise exception 'That message is gone'; end if;
  update public.wc70_lives set pinned_chat = p_chat where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null;
  if not found then raise exception 'Only the host can do that'; end if;
end $$;

create or replace function public.wc71_slow(p_live uuid, p_seconds int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc70_lives set slow_seconds = greatest(0, least(coalesce(p_seconds, 0), 60)) where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null;
  if not found then raise exception 'Only the host can do that'; end if;
end $$;

-- Movie night: red curtains open for everyone who comes in.
create or replace function public.wc71_movie_night(p_live uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc70_lives set movie_night = coalesce(p_on, false) where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null;
  if not found then raise exception 'Only the host can do that'; end if;
end $$;

create or replace function public.wc71_sounds(p_live uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  update public.wc70_lives set allow_sounds = coalesce(p_on, true) where id = p_live and (host_id = auth.uid() or public.wc70_is_owner(auth.uid())) and ended_at is null;
  if not found then raise exception 'Only the host can do that'; end if;
end $$;

create or replace function public.wc71_my_glow() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select color from public.wc71_glow where user_id = auth.uid();
$$;
create or replace function public.wc71_set_glow(p_color text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if p_color is null then delete from public.wc71_glow where user_id = auth.uid(); return; end if;
  if lower(p_color) !~ '^#[0-9a-f]{6}$' then raise exception 'Pick a color'; end if;
  insert into public.wc71_glow (user_id, color) values (auth.uid(), lower(p_color)) on conflict (user_id) do update set color = excluded.color;
end $$;

-- wc71_on_live was replaced by live-alerts.sql. Change it there, not here.
-- Tells people who can watch. At most once an hour per host, and it can never stop a live from starting.
alter table public.wc61_notifications drop constraint if exists wc61_notifications_kind_check;
alter table public.wc61_notifications add constraint wc61_notifications_kind_check check (kind = any (array['comment', 'follow', 'like', 'message', 'group_invite', 'live']));

create or replace function public.wc71_on_live() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare who uuid[]; push uuid[]; host text; secret text;
begin
  begin
    if exists (select 1 from public.wc61_notifications where actor_id = new.host_id and kind = 'live' and created_at > now() - interval '1 hour') then return new; end if;
    select array_agg(f.follower_id) into who from public.user_follows f
      where f.following_id = new.host_id and f.follower_id <> new.host_id and public.wc70_can_watch(f.follower_id, new.id);
    if who is null then return new; end if;
    insert into public.wc61_notifications (recipient_id, actor_id, kind, source_key) select r, new.host_id, 'live', 'live:' || new.id || ':' || r from unnest(who) r on conflict do nothing;
  exception when others then return new;
  end;
  -- Phone alerts are separate, so a problem there can't take the in-app notification with it.
  begin
    select array_agg(r) into push from unnest(who) r where exists (select 1 from public.wc65_push_subscriptions s where s.user_id = r)
      and coalesce((select p.posts from public.wc65_push_prefs p where p.user_id = r), true);
    select username into host from public.profiles where id = new.host_id;
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
    if push is not null and secret is not null then
      perform net.http_post(url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify',
        headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
        body := jsonb_build_object('recipients', to_jsonb(push[1:200]), 'title', '@' || host, 'body', 'is live now', 'url', '/live/' || new.id::text, 'tag', 'live-' || new.id::text));
    end if;
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists wc71_on_live on public.wc70_lives;
create trigger wc71_on_live after insert on public.wc70_lives for each row execute function public.wc71_on_live();

do $$ declare t text; f record; begin
  foreach t in array array['votes', 'ballots', 'glow'] loop
    execute format('alter table public.wc71_%s enable row level security', t);
    execute format('revoke all on public.wc71_%s from public, anon, authenticated', t);
    execute format('grant all on public.wc71_%s to service_role', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc71\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('wc71_vote', 'wc71_end_vote', 'wc71_pin', 'wc71_slow', 'wc71_movie_night', 'wc71_sounds', 'wc71_my_glow', 'wc71_set_glow') then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.proname = 'wc71_start_vote' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
