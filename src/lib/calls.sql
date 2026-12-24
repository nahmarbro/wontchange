-- Calls in direct messages: one person rings the other. Voice first, and either camera can come on during the call.
-- Additive only: 2 new tables and new functions. No existing table, row or policy is changed.
-- Run after live.sql: calls share its monthly data allowance (wc70_usage, wc70_over_limit).
-- Media goes through Cloudflare Realtime, like lives. calls.functions.ts asks these functions before every media request.
begin;

create table if not exists public.wc87_calls (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  video boolean not null default false,             -- started as a video call
  status text not null default 'ringing' check (status in ('ringing', 'active', 'ended')),
  reason text check (reason in ('missed', 'cancelled', 'declined', 'hungup', 'lost', 'limit', 'stopped')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  check (caller_id <> callee_id)
);
create index if not exists wc87_calls_caller on public.wc87_calls (caller_id, created_at desc);
create index if not exists wc87_calls_callee on public.wc87_calls (callee_id, created_at desc);
create index if not exists wc87_calls_chat on public.wc87_calls (chat_id);

-- Each person's end of the call. Holds Cloudflare session ids, so no browser may read it.
create table if not exists public.wc87_sides (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.wc87_calls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  copy uuid not null,                               -- which open copy of the app is on the call
  session_id text,
  sent jsonb not null default '[]'::jsonb,          -- [{"mid","name","kind"}]
  quiet boolean not null default false,
  cam_off boolean not null default true,
  beat_at timestamptz not null default now(),
  unique (call_id, user_id)
);
create index if not exists wc87_sides_user on public.wc87_sides (user_id);

alter table public.wc87_calls enable row level security;
alter table public.wc87_sides enable row level security;
revoke all on public.wc87_calls, public.wc87_sides from public, anon, authenticated;
grant all on public.wc87_calls, public.wc87_sides to service_role;
-- The two people can see their own calls. That is what makes the other phone ring right away.
grant select on public.wc87_calls to authenticated;
drop policy if exists wc87_calls_own on public.wc87_calls;
create policy wc87_calls_own on public.wc87_calls for select to authenticated using ((select auth.uid()) in (caller_id, callee_id));
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'wc87_calls') then
    alter publication supabase_realtime add table public.wc87_calls;
  end if;
end $$;

-- ===== Inside helpers. Nobody can call these from a browser. =====

-- Two people may be on a call: both accounts fine, and neither blocked the other.
create or replace function public.wc87_ok(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (select count(*) from public.profiles where id in (p_a, p_b) and not suspended) = 2 and not public.wc67_blocked(p_a, p_b);
$$;

-- Ends a call once. A call nobody answered leaves a note in the chat, which also sends the usual message alert.
create or replace function public.wc87_end(p_call uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.wc87_calls;
begin
  update public.wc87_calls set status = 'ended', reason = p_reason, ended_at = now() where id = p_call and status <> 'ended' returning * into c;
  if not found then return; end if;
  update public.wc87_sides set sent = '[]'::jsonb, session_id = null where call_id = p_call;
  if p_reason in ('missed', 'cancelled') and c.answered_at is null and public.wc87_ok(c.caller_id, c.callee_id) then
    begin
      insert into public.wc3_messages (chat_id, sender_id, body) values (c.chat_id, c.caller_id, case when c.video then '📹 Missed video call' else '📞 Missed voice call' end);
    exception when others then null; -- The call still ends if the note can't be saved.
    end;
  end if;
end $$;

-- Closes calls that were left hanging: rang too long, the caller vanished, or somebody has been gone for a minute.
create or replace function public.wc87_tidy(p_users uuid[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select c.id, c.status from public.wc87_calls c
    where c.status <> 'ended' and (c.caller_id = any (p_users) or c.callee_id = any (p_users))
      and case when c.status = 'ringing'
        then c.created_at < now() - interval '45 seconds' or exists (select 1 from public.wc87_sides s where s.call_id = c.id and s.user_id = c.caller_id and s.beat_at < now() - interval '15 seconds')
        else exists (select 1 from public.wc87_sides s where s.call_id = c.id and s.beat_at < now() - interval '60 seconds') end
  loop
    perform public.wc87_end(r.id, case when r.status = 'ringing' then 'missed' else 'lost' end);
  end loop;
end $$;

-- Rings the other phone. Never blocks the call: any problem here is swallowed.
create or replace function public.wc87_ring(p_call uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.wc87_calls; who text; secret text;
begin
  select * into c from public.wc87_calls where id = p_call;
  if not exists (select 1 from public.wc65_push_subscriptions s where s.user_id = c.callee_id)
    or not coalesce((select p.messages from public.wc65_push_prefs p where p.user_id = c.callee_id), true) then return; end if;
  select username into who from public.profiles where id = c.caller_id;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
  if secret is null then return; end if;
  perform net.http_post(url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify',
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
    body := jsonb_build_object('recipients', jsonb_build_array(c.callee_id), 'title', '@' || who, 'body', case when c.video then 'is video calling you' else 'is calling you' end,
      'url', '/messages?chat=' || c.chat_id::text, 'tag', 'call-' || c.id::text, 'ttl', 40, 'urgent', true));
exception when others then null;
end $$;

-- ===== Called by the browser. auth.uid() decides who you are. =====

-- Starts ringing. If they are already ringing you in this chat, this picks up instead.
create or replace function public.wc87_call(p_chat uuid, p_video boolean, p_copy uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); other uuid; theirs uuid; new_id uuid;
begin
  perform public.wc61_assert_active();
  if p_copy is null then raise exception 'Something went wrong. Try again.'; end if;
  select m.user_id into other from public.wc3_members m join public.wc3_chats c on c.id = m.chat_id and c.kind = 'direct'
    where m.chat_id = p_chat and m.user_id <> me and exists (select 1 from public.wc3_members x where x.chat_id = p_chat and x.user_id = me);
  if other is null then raise exception 'You can only call people from a direct message.'; end if;
  -- Always lock in the same order, so two people calling each other at the same moment can't get stuck.
  perform pg_advisory_xact_lock(hashtextextended('wc87:' || least(me, other)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('wc87:' || greatest(me, other)::text, 0));
  if not public.wc87_ok(me, other) then raise exception 'You can''t call this person.'; end if;
  if not public.wc3_mutual(me, other) then raise exception 'You can call people once you both follow each other.'; end if;
  if public.wc70_over_limit() then raise exception 'Calls are paused until next month.'; end if;
  perform public.wc87_tidy(array[me, other]);

  select id into theirs from public.wc87_calls where status = 'ringing' and caller_id = other and callee_id = me;
  if theirs is not null then
    perform public.wc87_answer(theirs, true, p_copy);
    return theirs;
  end if;
  if exists (select 1 from public.wc87_calls where status <> 'ended' and me in (caller_id, callee_id)) then raise exception 'You''re already on a call.'; end if;
  if exists (select 1 from public.wc87_calls where status <> 'ended' and other in (caller_id, callee_id)) then raise exception 'They''re on another call. Try again later.'; end if;
  if (select count(*) from public.wc87_calls where caller_id = me and callee_id = other and answered_at is null and created_at > now() - interval '10 minutes'
      and created_at > coalesce((select max(answered_at) from public.wc87_calls where answered_at is not null and ((caller_id = me and callee_id = other) or (caller_id = other and callee_id = me))), '-infinity')) >= 4 then
    raise exception 'You''ve called a few times. Give them a few minutes.';
  end if;

  insert into public.wc87_calls (chat_id, caller_id, callee_id, video) values (p_chat, me, other, coalesce(p_video, false)) returning id into new_id;
  insert into public.wc87_sides (call_id, user_id, copy) values (new_id, me, p_copy);
  perform public.wc87_ring(new_id);
  return new_id;
end $$;

-- Who is ringing you right now, if anybody.
create or replace function public.wc87_ringing() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.wc87_calls where callee_id = me and status = 'ringing') then return null; end if;
  perform public.wc61_assert_active();
  perform public.wc87_tidy(array[me]);
  return (select jsonb_build_object('id', c.id, 'video', c.video, 'peer', jsonb_build_object('id', p.id, 'username', p.username, 'avatar_url', p.avatar_url))
    from public.wc87_calls c join public.profiles p on p.id = c.caller_id
    where c.callee_id = me and c.status = 'ringing' and public.wc87_ok(me, c.caller_id) order by c.created_at desc limit 1);
end $$;

-- Pick up, or decline.
create or replace function public.wc87_answer(p_call uuid, p_yes boolean, p_copy uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.wc87_calls;
begin
  perform public.wc61_assert_active();
  select * into c from public.wc87_calls where id = p_call and callee_id = me for update;
  if not found then raise exception 'This call is over.'; end if;
  if not coalesce(p_yes, false) then
    if c.status = 'ringing' then perform public.wc87_end(p_call, 'declined'); end if;
    return;
  end if;
  if c.status = 'active' then raise exception 'You answered this call somewhere else.'; end if;
  if c.status = 'ended' or p_copy is null then raise exception 'This call is over.'; end if;
  if not public.wc87_ok(me, c.caller_id) then raise exception 'You can''t answer this call.'; end if;
  insert into public.wc87_sides (call_id, user_id, copy) values (p_call, me, p_copy) on conflict (call_id, user_id) do update set copy = excluded.copy, beat_at = now();
  update public.wc87_calls set status = 'active', answered_at = now() where id = p_call;
end $$;

-- Every few seconds: says you're still on, and returns what the screen needs.
create or replace function public.wc87_beat(p_call uuid, p_copy uuid, p_quiet boolean default false, p_cam_off boolean default true) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.wc87_calls; mine public.wc87_sides; theirs public.wc87_sides; peer uuid; secs numeric; rate bigint;
begin
  perform public.wc61_assert_active();
  select * into c from public.wc87_calls where id = p_call and me in (caller_id, callee_id);
  if not found then return jsonb_build_object('over', 'gone'); end if;
  peer := case when c.caller_id = me then c.callee_id else c.caller_id end;
  select * into mine from public.wc87_sides where call_id = p_call and user_id = me;
  if c.status <> 'ended' and (mine.id is null or mine.copy is distinct from p_copy) then return jsonb_build_object('over', 'moved'); end if;

  if c.status <> 'ended' then
    update public.wc87_sides set beat_at = now(), quiet = coalesce(p_quiet, false), cam_off = coalesce(p_cam_off, true) where id = mine.id;
    if not public.wc87_ok(me, peer) then perform public.wc87_end(p_call, 'stopped');
    elsif public.wc70_over_limit() then perform public.wc87_end(p_call, 'limit');
    else perform public.wc87_tidy(array[me]); end if;
    select * into c from public.wc87_calls where id = p_call;
  end if;
  if c.status = 'ended' then
    return jsonb_build_object('over', c.reason, 'caller', c.caller_id = me, 'seconds', case when c.answered_at is not null then floor(extract(epoch from c.ended_at - c.answered_at)) end);
  end if;

  select * into theirs from public.wc87_sides where call_id = p_call and user_id = peer;
  -- Counts toward the same monthly allowance as lives. A high estimate on purpose.
  if c.status = 'active' and theirs.sent <> '[]'::jsonb then
    secs := least(extract(epoch from now() - mine.beat_at), 15);
    rate := case when theirs.cam_off then 10000 else 90000 end;
    insert into public.wc70_usage (month, bytes) values (date_trunc('month', now() at time zone 'utc')::date, (secs * rate)::bigint)
      on conflict (month) do update set bytes = public.wc70_usage.bytes + excluded.bytes;
  end if;
  return (select jsonb_build_object('status', c.status, 'caller', c.caller_id = me, 'video', c.video,
      'seconds', case when c.answered_at is not null then floor(extract(epoch from now() - c.answered_at)) end,
      'peer', jsonb_build_object('id', p.id, 'username', p.username, 'avatar_url', p.avatar_url, 'quiet', coalesce(theirs.quiet, false), 'cam_off', coalesce(theirs.cam_off, true),
        'away', coalesce(theirs.beat_at < now() - interval '12 seconds', false),
        -- Changes whenever they reconnect, without giving away the session itself.
        'key', case when theirs.sent <> '[]'::jsonb then md5(theirs.session_id || theirs.sent::text) end))
    from public.profiles p where p.id = peer);
end $$;

-- Hang up. Before anybody answers, this cancels the call. Only the copy of the app that is on the call can do it.
create or replace function public.wc87_hangup(p_call uuid, p_copy uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.wc87_calls;
begin
  select k.* into c from public.wc87_calls k join public.wc87_sides s on s.call_id = k.id and s.user_id = me and s.copy = p_copy
    where k.id = p_call and me in (k.caller_id, k.callee_id) for update of k;
  if found then perform public.wc87_end(p_call, case when c.status = 'ringing' then 'cancelled' else 'hungup' end); end if;
end $$;

-- ===== Called by the app's server only, before it talks to Cloudflare. Media only ever moves on an answered call. =====
create or replace function public.wc87_live(p_user uuid, p_call uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc87_calls c where c.id = p_call and c.status = 'active' and p_user in (c.caller_id, c.callee_id) and public.wc87_ok(c.caller_id, c.callee_id));
$$;
create or replace function public.wc87_set_session(p_user uuid, p_call uuid, p_session text) returns boolean
language sql security definer set search_path = public, pg_temp as $$
  with done as (update public.wc87_sides set session_id = p_session, sent = '[]'::jsonb where call_id = p_call and user_id = p_user and public.wc87_live(p_user, p_call) returning 1) select exists (select 1 from done);
$$;
create or replace function public.wc87_session(p_user uuid, p_call uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select session_id from public.wc87_sides where call_id = p_call and user_id = p_user and public.wc87_live(p_user, p_call);
$$;
create or replace function public.wc87_sent(p_user uuid, p_call uuid, p_session text, p_tracks jsonb) returns boolean
language sql security definer set search_path = public, pg_temp as $$
  with done as (update public.wc87_sides set sent = p_tracks where call_id = p_call and user_id = p_user and session_id = p_session and public.wc87_live(p_user, p_call) returning 1) select exists (select 1 from done);
$$;
-- The other person's end, and nobody else's.
create or replace function public.wc87_source(p_user uuid, p_call uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('session', session_id, 'tracks', sent) from public.wc87_sides where call_id = p_call and user_id <> p_user and session_id is not null and sent <> '[]'::jsonb and public.wc87_live(p_user, p_call);
$$;

revoke all on function public.wc87_ok(uuid, uuid), public.wc87_end(uuid, text), public.wc87_tidy(uuid[]), public.wc87_ring(uuid), public.wc87_live(uuid, uuid), public.wc87_set_session(uuid, uuid, text),
  public.wc87_session(uuid, uuid), public.wc87_sent(uuid, uuid, text, jsonb), public.wc87_source(uuid, uuid), public.wc87_call(uuid, boolean, uuid), public.wc87_ringing(), public.wc87_answer(uuid, boolean, uuid),
  public.wc87_beat(uuid, uuid, boolean, boolean), public.wc87_hangup(uuid, uuid) from public, anon, authenticated;
grant execute on function public.wc87_live(uuid, uuid), public.wc87_set_session(uuid, uuid, text), public.wc87_session(uuid, uuid), public.wc87_sent(uuid, uuid, text, jsonb), public.wc87_source(uuid, uuid) to service_role;
grant execute on function public.wc87_call(uuid, boolean, uuid), public.wc87_ringing(), public.wc87_answer(uuid, boolean, uuid), public.wc87_beat(uuid, uuid, boolean, boolean), public.wc87_hangup(uuid, uuid) to authenticated;
commit;
