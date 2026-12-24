-- Public video lives share the free daily picture checks with profile pictures, so they use half as many:
-- one every 2 minutes and 60 a day, which is still about 2 hours of public video. A live ends after 6 minutes
-- without a passed check, so one missed check doesn't end it. Run after live-steady.sql. Safe to run again.
do $$
declare def text := pg_get_functiondef('public.wc86_beat(uuid,integer,boolean,boolean,boolean)'::regprocedure); pair text[]; begin
  if position('interval ''6 minutes''' in def) = 0 then
    foreach pair slice 1 in array array[
      ['l.checked_at < now() - interval ''4 minutes''', 'l.checked_at < now() - interval ''6 minutes'''],
      ['check_at < now() - interval ''60 seconds''', 'check_at < now() - interval ''120 seconds'''],
      ['check_at < now() - interval ''75 seconds''', 'check_at < now() - interval ''135 seconds'''],
      ['a picture is checked every minute', 'a picture is checked every 2 minutes']] loop
      if (length(def) - length(replace(def, pair[1], ''))) / length(pair[1]) <> 1 then raise exception 'wc86_beat has changed: %', pair[1]; end if;
      def := replace(def, pair[1], pair[2]);
    end loop;
    execute def;
  end if;
end $$;
alter table public.wc70_settings alter column day_checks set default 60;
update public.wc70_settings set day_checks = 60 where id = 1;
