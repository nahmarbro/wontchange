-- Games in lives: Imposter, hot seat, guess the song and aux battle, plus the hype meter and win streaks.
-- Additive only: 5 new tables and new functions. Runs after radio.sql.
-- The database deals the cards and keeps the time, so nobody's phone is ever told somebody else's secret.
create table if not exists public.wc96_games (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.wc70_lives(id) on delete cascade,
  kind text not null check (kind in ('imposter', 'hotseat', 'guess', 'aux')),
  phase text not null,
  players uuid[] not null,
  round int not null default 1,
  rounds int not null default 1,
  state jsonb not null default '{}'::jsonb, -- holds the secrets, so it never leaves the database whole
  began_at timestamptz not null default clock_timestamp(),
  ends_at timestamptz not null,
  over boolean not null default false
);
create unique index if not exists wc96_games_one on public.wc96_games (live_id) where not over;
create table if not exists public.wc96_moves (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.wc96_games(id) on delete cascade,
  round int not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  value text not null,
  unique (game_id, round, user_id, kind)
);
create index if not exists wc96_moves_user on public.wc96_moves (user_id);
create table if not exists public.wc96_asks (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.wc96_games(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 140),
  seat uuid, -- who had to answer it. Null while it waits
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists wc96_asks_game on public.wc96_asks (game_id, created_at);
create index if not exists wc96_asks_user on public.wc96_asks (user_id);
create table if not exists public.wc96_streaks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  streak int not null default 0,
  best int not null default 0,
  wins int not null default 0,
  week date not null default date_trunc('week', now() at time zone 'utc')::date,
  week_wins int not null default 0,
  chrome boolean not null default false -- 5 wins in one week. Kept for good
);
create table if not exists public.wc96_hype (
  live_id uuid primary key references public.wc70_lives(id) on delete cascade,
  is_on boolean not null default false,
  level real not null default 0,
  at timestamptz not null default clock_timestamp(),
  burst_at timestamptz
);

create or replace function public.wc96_lead(p_user uuid, p_live uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.wc70_can_talk(p_user, p_live) and (public.wc70_is_owner(p_user) or exists (select 1 from public.wc70_lives where id = p_live and host_id = p_user));
$$;
create or replace function public.wc96_name(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$ select jsonb_build_object('id', id, 'username', username) from public.profiles where id = p_user; $$;

-- Winners go up one and everybody else who played starts over.
create or replace function public.wc96_settle(p_winners uuid[], p_players uuid[]) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare wk date := date_trunc('week', now() at time zone 'utc')::date;
begin
  if coalesce(array_length(p_players, 1), 0) < 2 or coalesce(array_length(p_winners, 1), 0) = 0 then return; end if;
  insert into public.wc96_streaks as s (user_id, streak, best, wins, week, week_wins)
    select u, w, w, w, wk, w from (select distinct u, (u = any (p_winners))::int as w from unnest(p_players) u order by u) q
  on conflict (user_id) do update set
    streak = case when excluded.wins = 1 then s.streak + 1 else 0 end, best = greatest(s.best, case when excluded.wins = 1 then s.streak + 1 else 0 end), wins = s.wins + excluded.wins,
    week = wk, week_wins = case when s.week = wk then s.week_wins else 0 end + excluded.wins,
    chrome = s.chrome or (case when s.week = wk then s.week_wins else 0 end + excluded.wins) >= 5;
end $$;

create or replace function public.wc96_phase(p_game uuid, p_phase text, p_seconds int, p_state jsonb default '{}'::jsonb, p_round int default null) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.wc96_games set phase = p_phase, began_at = clock_timestamp(), ends_at = clock_timestamp() + make_interval(secs => p_seconds), state = state || p_state, round = coalesce(p_round, round) where id = p_game;
$$;

-- The next question for whoever is in the hot seat. Never one of their own.
create or replace function public.wc96_next_ask(p_game uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare who uuid; pick uuid;
begin
  select (g.state->>'seat')::uuid into who from public.wc96_games g where g.id = p_game;
  select a.id into pick from public.wc96_asks a where a.game_id = p_game and a.seat is null and a.user_id <> who order by a.created_at limit 1;
  update public.wc96_asks a set seat = who where a.id = pick;
  update public.wc96_games g set state = g.state || jsonb_build_object('ask', pick) where g.id = p_game;
end $$;
create or replace function public.wc96_take_seat(p_game uuid, p_round int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.wc96_games; who uuid;
begin
  select * into g from public.wc96_games where id = p_game;
  select u into who from unnest(g.players) u where not coalesce(g.state->'been', '[]'::jsonb) ? u::text and public.wc95_in(u, g.live_id) order by random() limit 1;
  if who is null then perform public.wc96_finish_seat(p_game); return; end if;
  perform public.wc96_phase(p_game, 'seat', 60, jsonb_build_object('seat', who, 'ask', null, 'been', coalesce(g.state->'been', '[]'::jsonb) || to_jsonb(who::text)), p_round);
  perform public.wc96_next_ask(p_game);
end $$;
-- The most "real answer" votes wins. Nobody wins a tie.
create or replace function public.wc96_finish_seat(p_game uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.wc96_games; top uuid[];
begin
  select * into g from public.wc96_games where id = p_game;
  select array_agg(q.seat) into top from (select a.seat, rank() over (order by count(*) desc) as place from public.wc96_moves m join public.wc96_asks a on m.kind = 'ask:' || a.id where m.game_id = p_game and m.value = 'real' group by a.seat) q where q.place = 1;
  if array_length(top, 1) is distinct from 1 then top := null; end if;
  perform public.wc96_settle(top, g.players);
  perform public.wc96_phase(p_game, 'result', 12, jsonb_build_object('winners', coalesce(to_jsonb(top), '[]'::jsonb)));
end $$;
create or replace function public.wc96_new_song(p_game uuid, p_round int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.wc96_games; song uuid; names jsonb;
begin
  select * into g from public.wc96_games where id = p_game;
  select id into song from public.wc3_tracks where not coalesce(g.state->'heard', '[]'::jsonb) ? id::text order by random() limit 1;
  if song is null then select id into song from public.wc3_tracks order by random() limit 1; end if;
  select jsonb_agg(q.title order by random()) into names from (select title from public.wc3_tracks where id = song
    union all (select title from (select distinct title from public.wc3_tracks where lower(btrim(title)) <> (select lower(btrim(title)) from public.wc3_tracks where id = song)) o order by random() limit 3)) q;
  perform public.wc96_phase(p_game, 'play', 22, jsonb_build_object('track', song, 'names', names, 'got', null, 'heard', coalesce(g.state->'heard', '[]'::jsonb) || to_jsonb(song::text)), p_round);
end $$;

-- Moves a game along once its time is up, or when the host says so. The caller holds the lock on the game.
create or replace function public.wc96_step(p_game uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.wc96_games; caught boolean; won uuid[]; a int; b int; everyone uuid[];
begin
  select * into g from public.wc96_games where id = p_game;
  if g.over then return; end if;
  if g.phase = 'result' then update public.wc96_games set over = true where id = p_game; return; end if;
  if g.kind = 'imposter' then
    if g.phase = 'talk' then perform public.wc96_phase(p_game, 'vote', 30); return; end if;
    -- Caught only if they alone have the most votes.
    select coalesce(array_agg(q.value) = array[g.state->>'imposter'], false) into caught from (select value, rank() over (order by count(*) desc) as place from public.wc96_moves where game_id = p_game and kind = 'vote' group by value) q where q.place = 1;
    won := case when caught then array_remove(g.players, (g.state->>'imposter')::uuid) else array[(g.state->>'imposter')::uuid] end;
    perform public.wc96_settle(won, g.players);
    perform public.wc96_phase(p_game, 'result', 14, jsonb_build_object('caught', caught, 'winners', to_jsonb(won)));
  elsif g.kind = 'hotseat' then
    if g.round >= g.rounds then perform public.wc96_finish_seat(p_game); else perform public.wc96_take_seat(p_game, g.round + 1); end if;
  elsif g.kind = 'guess' then
    if g.phase = 'play' then perform public.wc96_phase(p_game, 'reveal', 6); return; end if;
    if g.round < g.rounds then perform public.wc96_new_song(p_game, g.round + 1); return; end if;
    select array_agg(q.u) into won from (select key::uuid as u, rank() over (order by value::int desc) as place from jsonb_each_text(coalesce(g.state->'scores', '{}'::jsonb))) q where q.place = 1;
    select array_agg(distinct user_id) into everyone from public.wc96_moves where game_id = p_game;
    if array_length(won, 1) is distinct from 1 then won := null; end if;
    perform public.wc96_settle(won, everyone);
    perform public.wc96_phase(p_game, 'result', 14, jsonb_build_object('winners', coalesce(to_jsonb(won), '[]'::jsonb)));
  else
    if g.phase = 'pick' then
      if g.state ? 'a' and g.state ? 'b' then perform public.wc96_phase(p_game, 'a', 40); else update public.wc96_games set over = true where id = p_game; end if;
    elsif g.phase = 'a' then perform public.wc96_phase(p_game, 'b', 40);
    elsif g.phase = 'b' then perform public.wc96_phase(p_game, 'vote', 20);
    else
      select count(*) filter (where value = 'a'), count(*) filter (where value = 'b') into a, b from public.wc96_moves where game_id = p_game and kind = 'vote';
      won := case when a > b then array[g.players[1]] when b > a then array[g.players[2]] end;
      perform public.wc96_settle(won, g.players);
      perform public.wc96_phase(p_game, 'result', 14, jsonb_build_object('votes', jsonb_build_array(a, b), 'winners', coalesce(to_jsonb(won), '[]'::jsonb)));
    end if;
  end if;
end $$;

create or replace function public.wc96_start(p_live uuid, p_kind text, p_a uuid default null, p_b uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); up uuid[]; gid uuid; words text[] := array['Skatepark','Thrift store','Rave','Airport','Record store','Barbershop','Movie theater','Beach','Tattoo shop','Arcade','Rooftop','Subway','Concert','Sneaker drop','Diner','Photo booth','House party','Gas station','Mall','Road trip','Sleepover','Studio','Runway show','Laundromat','Food truck','Prom'];
begin
  perform public.wc61_assert_active();
  if not public.wc96_lead(me, p_live) then raise exception 'Only the host can start a game'; end if;
  perform 1 from public.wc70_lives where id = p_live and ended_at is null for update;
  if not found then raise exception 'This live is over'; end if;
  if exists (select 1 from public.wc96_games where live_id = p_live and not over and phase <> 'result') then raise exception 'Finish the game that''s on first'; end if;
  update public.wc96_games set over = true where live_id = p_live and not over;
  select array_agg(user_id) into up from public.wc70_people where live_id = p_live and role = 'stage' and beat_at > now() - interval '30 seconds';
  if p_kind = 'imposter' then
    if coalesce(array_length(up, 1), 0) < 3 then raise exception 'Imposter needs 3 people up on the live'; end if;
    insert into public.wc96_games (live_id, kind, phase, players, ends_at, state) values (p_live, p_kind, 'talk', up, clock_timestamp() + interval '100 seconds',
      jsonb_build_object('word', words[1 + floor(random() * array_length(words, 1))::int], 'imposter', up[1 + floor(random() * array_length(up, 1))::int]));
  elsif p_kind = 'hotseat' then
    if coalesce(array_length(up, 1), 0) < 2 then raise exception 'Hot seat needs 2 people up on the live'; end if;
    insert into public.wc96_games (live_id, kind, phase, players, rounds, ends_at) values (p_live, p_kind, 'seat', up, least(5, array_length(up, 1)), clock_timestamp()) returning id into gid;
    perform public.wc96_take_seat(gid, 1);
  elsif p_kind = 'guess' then
    if (select count(distinct lower(btrim(title))) from public.wc3_tracks) < 4 then raise exception 'Guess the song needs 4 songs in the music library'; end if;
    insert into public.wc96_games (live_id, kind, phase, players, rounds, ends_at) values (p_live, p_kind, 'play', coalesce(up, '{}'), 5, clock_timestamp()) returning id into gid;
    perform public.wc96_new_song(gid, 1);
  elsif p_kind = 'aux' then
    if p_a is null or p_b is null or p_a = p_b or not (array[p_a, p_b] <@ coalesce(up, '{}')) then raise exception 'Pick two people who are up on the live'; end if;
    insert into public.wc96_games (live_id, kind, phase, players, ends_at) values (p_live, p_kind, 'pick', array[p_a, p_b], clock_timestamp() + interval '90 seconds');
  else raise exception 'Unknown game'; end if;
end $$;

create or replace function public.wc96_act(p_live uuid, p_do text, p_value text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); g public.wc96_games; side text; done boolean;
begin
  perform public.wc61_assert_active();
  if not public.wc70_can_talk(me, p_live) or not public.wc95_in(me, p_live) then raise exception 'You can''t play in this one'; end if;
  select * into g from public.wc96_games where live_id = p_live and not over for update;
  if not found then raise exception 'That game is over'; end if;
  if p_do = 'stop' then
    if not public.wc96_lead(me, p_live) then raise exception 'Only the host can do that'; end if;
    update public.wc96_games set over = true where id = g.id; return;
  elsif p_do = 'next' then
    if g.kind = 'hotseat' and g.phase = 'seat' and g.state->>'seat' = me::text then perform public.wc96_next_ask(g.id); return; end if;
    if not public.wc96_lead(me, p_live) then raise exception 'Only the host can do that'; end if;
    -- Pressed again on a phase that has already moved on.
    if p_value is distinct from g.phase || g.round then return; end if;
    perform public.wc96_step(g.id); return;
  end if;
  if g.ends_at < clock_timestamp() then return; end if;
  if g.kind = 'imposter' and g.phase = 'vote' and p_do = 'vote' then
    if not (me = any (g.players)) or p_value = me::text or not (p_value = any (g.players::text[])) then raise exception 'Pick somebody else who''s playing'; end if;
    insert into public.wc96_moves (game_id, round, user_id, kind, value) values (g.id, 1, me, 'vote', p_value) on conflict (game_id, round, user_id, kind) do update set value = excluded.value;
    if (select count(*) from public.wc96_moves where game_id = g.id and kind = 'vote') >= array_length(g.players, 1) then perform public.wc96_step(g.id); end if;
  elsif g.kind = 'hotseat' and g.phase = 'seat' and p_do in ('real', 'cap') then
    if g.state->>'ask' is null or g.state->>'seat' = me::text then return; end if;
    insert into public.wc96_moves (game_id, round, user_id, kind, value) values (g.id, g.round, me, 'ask:' || (g.state->>'ask'), p_do) on conflict (game_id, round, user_id, kind) do update set value = excluded.value;
  elsif g.kind = 'guess' and g.phase = 'play' and p_do = 'guess' then
    -- One try each. The first right one takes the round.
    insert into public.wc96_moves (game_id, round, user_id, kind, value) values (g.id, g.round, me, 'guess', left(p_value, 200)) on conflict do nothing returning true into done;
    if done and exists (select 1 from public.wc3_tracks where id = (g.state->>'track')::uuid and title = p_value) then
      perform public.wc96_phase(g.id, 'reveal', 6, jsonb_build_object('got', me, 'scores', coalesce(g.state->'scores', '{}'::jsonb) || jsonb_build_object(me::text, coalesce((g.state->'scores'->>me::text)::int, 0) + 1)));
    end if;
  elsif g.kind = 'aux' and g.phase = 'pick' and p_do = 'pick' then
    side := case me when g.players[1] then 'a' when g.players[2] then 'b' end;
    if side is null then raise exception 'This one is between two other people'; end if;
    if not exists (select 1 from public.wc3_tracks where id = p_value::uuid) then raise exception 'That song is gone'; end if;
    update public.wc96_games set state = state || jsonb_build_object(side, p_value) where id = g.id returning state ? 'a' and state ? 'b' into done;
    if done then perform public.wc96_step(g.id); end if;
  elsif g.kind = 'aux' and g.phase = 'vote' and p_do = 'vote' then
    if me = any (g.players) then raise exception 'You''re in this one'; end if;
    if p_value not in ('a', 'b') then raise exception 'Pick one of the two'; end if;
    insert into public.wc96_moves (game_id, round, user_id, kind, value) values (g.id, 1, me, 'vote', p_value) on conflict (game_id, round, user_id, kind) do update set value = excluded.value;
  end if;
end $$;

-- A question for the hot seat, after the app's server has checked it.
create or replace function public.wc96_ask(p_user uuid, p_live uuid, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.wc96_games;
begin
  perform public.wc67_assert_user(p_user);
  if not public.wc70_can_talk(p_user, p_live) then raise exception 'You can''t play in this one'; end if;
  select * into g from public.wc96_games where live_id = p_live and kind = 'hotseat' and phase = 'seat' and not over for update;
  if not found then raise exception 'Nobody''s in the hot seat right now'; end if;
  if (select count(*) from public.wc96_asks where game_id = g.id and user_id = p_user and seat is null) >= 3 then raise exception 'You already have 3 questions waiting'; end if;
  if p_body is null then return; end if;
  insert into public.wc96_asks (game_id, user_id, body) values (g.id, p_user, btrim(p_body));
  if g.state->>'ask' is null then perform public.wc96_next_ask(g.id); end if;
end $$;

create or replace function public.wc96_hype_on(p_live uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.wc61_assert_active();
  if not public.wc96_lead(auth.uid(), p_live) then raise exception 'Only the host can do that'; end if;
  insert into public.wc96_hype (live_id, is_on) values (p_live, p_on) on conflict (live_id) do update set is_on = excluded.is_on, level = 0, burst_at = null, at = clock_timestamp();
end $$;

-- Everything the games need on screen. Brings your hype taps along, and moves a game on when its time is up.
create or replace function public.wc96_see(p_live uuid, p_taps int default 0) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); g public.wc96_games; h public.wc96_hype; room int; lvl real; game jsonb; t record; sid text;
begin
  if not public.wc70_can_watch(me, p_live) then return null; end if;
  if p_taps > 0 and public.wc95_in(me, p_live) then
    select count(*) into room from public.wc70_people where live_id = p_live and role <> 'removed' and beat_at > now() - interval '30 seconds';
    select * into h from public.wc96_hype where live_id = p_live and is_on for update;
    if found then
      lvl := greatest(0, h.level - 3 * extract(epoch from clock_timestamp() - h.at)) + least(p_taps, 30) * 100.0 / (15 + 8 * room);
      update public.wc96_hype set level = case when lvl >= 100 then 0 else lvl end, at = clock_timestamp(), burst_at = case when lvl >= 100 then clock_timestamp() else burst_at end where live_id = p_live;
    end if;
  end if;
  select * into h from public.wc96_hype where live_id = p_live and is_on;
  select * into g from public.wc96_games where live_id = p_live and not over;
  if found and g.ends_at < clock_timestamp() then
    -- Whoever gets here first moves it on. Everybody else just looks.
    perform 1 from public.wc96_games where id = g.id and not over and phase = g.phase and round = g.round for update skip locked;
    if found then perform public.wc96_step(g.id); end if;
    select * into g from public.wc96_games where live_id = p_live and not over;
  end if;
  if g.id is not null then
    game := jsonb_build_object('id', g.id, 'kind', g.kind, 'phase', g.phase, 'round', g.round, 'rounds', g.rounds, 'began', (extract(epoch from g.began_at) * 1000)::bigint, 'ends', (extract(epoch from g.ends_at) * 1000)::bigint,
      'players', (select jsonb_agg(public.wc96_name(u) order by n) from unnest(g.players) with ordinality x(u, n)), 'playing', me = any (g.players),
      'winners', case when g.phase = 'result' then coalesce((select jsonb_agg(public.wc96_name(u::uuid)) from jsonb_array_elements_text(g.state->'winners') u), '[]'::jsonb) end);
    if g.kind = 'imposter' then
      game := game || jsonb_build_object('card', case when me::text = g.state->>'imposter' then '{"imposter": true}'::jsonb when me = any (g.players) then jsonb_build_object('word', g.state->>'word') end,
        'voted', (select count(*) from public.wc96_moves where game_id = g.id and kind = 'vote'), 'mine', (select value from public.wc96_moves where game_id = g.id and kind = 'vote' and user_id = me));
      if g.phase = 'result' then game := game || jsonb_build_object('caught', g.state->'caught', 'word', g.state->>'word', 'imposter', public.wc96_name((g.state->>'imposter')::uuid)); end if;
    elsif g.kind = 'hotseat' then
      sid := g.state->>'ask';
      game := game || jsonb_build_object('seat', public.wc96_name((g.state->>'seat')::uuid),
        'ask', (select jsonb_build_object('body', a.body, 'by', u.username) from public.wc96_asks a join public.profiles u on u.id = a.user_id where a.id = sid::uuid and not public.wc67_blocked(me, a.user_id)),
        'mine', (select value from public.wc96_moves where game_id = g.id and kind = 'ask:' || sid and user_id = me),
        'real', (select count(*) from public.wc96_moves where game_id = g.id and kind = 'ask:' || sid and value = 'real'), 'cap', (select count(*) from public.wc96_moves where game_id = g.id and kind = 'ask:' || sid and value = 'cap'),
        'waiting', (select count(*) from public.wc96_asks where game_id = g.id and seat is null));
    elsif g.kind = 'guess' then
      select k.title, k.artist, k.storage_path into t from public.wc3_tracks k where k.id = (g.state->>'track')::uuid;
      game := game || jsonb_build_object('names', g.state->'names', 'file', case when g.phase = 'play' then t.storage_path end, 'mine', (select value from public.wc96_moves where game_id = g.id and round = g.round and kind = 'guess' and user_id = me),
        'scores', (select coalesce(jsonb_agg(public.wc96_name(key::uuid) || jsonb_build_object('n', value::int) order by value::int desc), '[]'::jsonb) from jsonb_each_text(coalesce(g.state->'scores', '{}'::jsonb))));
      if g.phase = 'reveal' then game := game || jsonb_build_object('answer', t.title, 'got', public.wc96_name((g.state->>'got')::uuid)); end if;
    else
      select k.title, k.artist, k.storage_path into t from public.wc3_tracks k where k.id = (g.state->>(case when g.phase = 'b' then 'b' else 'a' end))::uuid;
      game := game || jsonb_build_object('picked', jsonb_build_array(g.state ? 'a', g.state ? 'b'), 'file', case when g.phase in ('a', 'b') then t.storage_path end, 'song', case when g.phase in ('a', 'b') then t.title end,
        'mine', (select value from public.wc96_moves where game_id = g.id and kind = 'vote' and user_id = me), 'votes', case when g.phase = 'result' then g.state->'votes' end);
    end if;
  end if;
  return jsonb_build_object('now', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'lead', public.wc96_lead(me, p_live), 'game', game,
    'hype', case when h.live_id is not null then jsonb_build_object('level', round(greatest(0, h.level - 3 * extract(epoch from clock_timestamp() - h.at)))::int, 'burst', (extract(epoch from h.burst_at) * 1000)::bigint) end,
    'streaks', (select coalesce(jsonb_object_agg(s.user_id, s.streak), '{}'::jsonb) from public.wc96_streaks s join public.wc70_people x on x.user_id = s.user_id and x.live_id = p_live where s.streak >= 2));
end $$;

-- This week's wins, and how you're doing.
create or replace function public.wc96_board() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with wk as (select date_trunc('week', now() at time zone 'utc')::date as w)
  select jsonb_build_object(
    'top', (select coalesce(jsonb_agg(jsonb_build_object('id', q.user_id, 'username', q.username, 'avatar_url', q.avatar_url, 'wins', q.week_wins, 'streak', q.streak) order by q.week_wins desc, q.streak desc, q.username), '[]'::jsonb)
      from (select s.*, u.username, u.avatar_url from public.wc96_streaks s join public.profiles u on u.id = s.user_id and not u.suspended, wk where s.week = wk.w and s.week_wins > 0 and not public.wc67_blocked(auth.uid(), s.user_id) order by s.week_wins desc, s.streak desc, u.username limit 10) q),
    'hot', (select jsonb_build_object('id', u.id, 'username', u.username, 'streak', s.streak) from public.wc96_streaks s join public.profiles u on u.id = s.user_id and not u.suspended where s.streak >= 2 and not public.wc67_blocked(auth.uid(), u.id) order by s.streak desc, s.wins desc, u.username limit 1),
    'me', (select jsonb_build_object('streak', s.streak, 'best', s.best, 'wins', s.wins, 'week', case when s.week = wk.w then s.week_wins else 0 end, 'chrome', s.chrome) from public.wc96_streaks s, wk where s.user_id = auth.uid()))
  where auth.uid() is not null;
$$;

do $$ declare t text; f record; begin
  foreach t in array array['games', 'moves', 'asks', 'streaks', 'hype'] loop
    execute format('alter table public.wc96_%s enable row level security', t);
    execute format('revoke all on public.wc96_%s from public, anon, authenticated', t);
    execute format('grant all on public.wc96_%s to service_role', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wc96\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('wc96_see', 'wc96_start', 'wc96_act', 'wc96_hype_on', 'wc96_board') then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.proname = 'wc96_ask' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
