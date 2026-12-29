-- "Is live now" alerts reach the iPhone app as well as browsers, and the owner's public lives are announced to everybody.
-- Run after live-extras.sql, co-owner.sql and ios-push.sql. Replaces wc71_on_live, so change it here from now on.

-- Somewhere to send an alert to: a browser or an iPhone.
create or replace function public.wc105_has_device(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.wc65_push_subscriptions where user_id = p_user)
      or exists (select 1 from public.wc101_phones where user_id = p_user);
$$;
revoke all on function public.wc105_has_device(uuid) from public, anon, authenticated;

-- Everybody else's lives: followers who can watch, once an hour at most.
-- The owner's: every member who can watch when it's public (followers when it's for friends), every time.
-- The five minutes only stop a dropped connection from announcing the same live twice.
-- Nothing in here can stop a live from starting.
create or replace function public.wc71_on_live() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare who uuid[]; push uuid[]; host text; secret text; top boolean; i int;
begin
  begin
    top := public.wc82_is_top(new.host_id);
    if exists (select 1 from public.wc61_notifications where actor_id = new.host_id and kind = 'live'
      and created_at > now() - case when top then interval '5 minutes' else interval '1 hour' end) then return new; end if;
    if top and new.is_public then
      select array_agg(p.id) into who from public.profiles p where p.id <> new.host_id and public.wc70_can_watch(p.id, new.id);
    else
      select array_agg(f.follower_id) into who from public.user_follows f
        where f.following_id = new.host_id and f.follower_id <> new.host_id and public.wc70_can_watch(f.follower_id, new.id);
    end if;
    if who is null then return new; end if;
    insert into public.wc61_notifications (recipient_id, actor_id, kind, source_key) select r, new.host_id, 'live', 'live:' || new.id || ':' || r from unnest(who) r on conflict do nothing;
  exception when others then return new;
  end;
  -- Phone alerts are separate, so a problem there can't take the in-app notification with it.
  begin
    select array_agg(r) into push from unnest(who) r where public.wc105_has_device(r)
      and coalesce((select p.posts from public.wc65_push_prefs p where p.user_id = r), true);
    select username into host from public.profiles where id = new.host_id;
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'wc65_push_secret';
    if push is not null and secret is not null then
      -- push-notify takes 200 people at a time.
      for i in 0 .. (cardinality(push) - 1) / 200 loop
        perform net.http_post(url := 'https://ozkmtafvxpzgdwrmhyrc.supabase.co/functions/v1/push-notify',
          headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
          body := jsonb_build_object('recipients', to_jsonb(push[i * 200 + 1 : (i + 1) * 200]),
            'title', '@' || host || case when top then ' is live right now' else '' end,
            'body', case when top then new.title || ' · Tap to join' else 'is live now' end,
            'url', '/live/' || new.id::text, 'tag', 'live-' || new.id::text));
      end loop;
    end if;
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.wc71_on_live() from public, anon, authenticated;
