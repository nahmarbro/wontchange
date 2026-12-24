-- Owner's choice (2026-12-24): public video lives share the free daily picture checks with profile pictures, so they
-- use very few. One check every 10 minutes and 20 a day, and running out never closes a live or stops a new one.
-- A check that sees something bad still ends the live, and so do reports and staff.
-- Run after live-steady.sql and co-owner.sql. Safe to run again.
do $$
declare def text := pg_get_functiondef('public.wc86_beat(uuid,integer,boolean,boolean,boolean)'::regprocedure); made text; begin
  if position('''unchecked'' where id = p_live' in def) > 0 then
    -- The part that ended a live nobody could check. The first ? matters: without it Postgres matches as much as it can.
    made := regexp_replace(def, '    if l\.checked_at < now\(\) - interval ''\d+? minutes'' then.*?    end if;\n', '');
    if made = def or position('''unchecked'' where id = p_live' in made) > 0 then raise exception 'wc86_beat has changed: cutoff'; end if;
    def := made;
    made := regexp_replace(def, 'check_at < now\(\) - interval ''(60|120) seconds''', 'check_at < now() - interval ''600 seconds''');
    if made = def then raise exception 'wc86_beat has changed: interval'; end if;
    def := made;
    made := regexp_replace(def, 'check_at < now\(\) - interval ''(75|135) seconds''', 'check_at < now() - interval ''615 seconds''');
    if made = def then raise exception 'wc86_beat has changed: turn'; end if;
    def := regexp_replace(made, 'a picture is checked every (minute|2 minutes)', 'a picture is checked every 10 minutes while there are checks left');
    execute def;
  end if;
  def := pg_get_functiondef('public.wc70_start(uuid,text,boolean,boolean)'::regprocedure);
  if position('Public video is done for today' in def) > 0 then
    made := regexp_replace(def, '    if not p_voice and public\.wc70_checks_left\(\) < 5 then [^\n]*\n', '');
    if position('Public video is done for today' in made) > 0 then raise exception 'wc70_start has changed'; end if;
    execute made;
  end if;
end $$;
alter table public.wc70_settings alter column day_checks set default 20;
update public.wc70_settings set day_checks = 20 where id = 1;
