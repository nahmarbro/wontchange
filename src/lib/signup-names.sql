-- New accounts skip the app's name check, because Supabase makes them. This gives a plain name to anybody who signs up
-- with one of the worst words, or a name that would pass for staff. Same idea as nameProblem() in moderation.ts.
-- Changes one function and no saved data. Run it again safely any time.
create or replace function public.wc105_bad_name(p text) returns boolean
language sql immutable set search_path = '' as $$
  select v ~ '^(the|mr|ur|your|im)?pa?edo(s|phile|phil|philes)?[0-9]*$'
      or v ~ '(child|kid|minor|preteen|underage)s?(ren)?(lover|porn|nudes)'
      or v ~ '(jailbait|pedophile|csam|nigger|faggot|kike)'
      or lower(regexp_replace(coalesce(p, ''), '[^a-zA-Z0-9]', '', 'g')) ~ '^(owner|admins?|administrator|staff|support|mods?|moderators?|official|wontchange(team|support|staff|official)?|apple(support)?)$'
  from (select translate(lower(regexp_replace(coalesce(p, ''), '[^a-zA-Z0-9]', '', 'g')), '013457', 'oieast') as v) x
$$;
revoke execute on function public.wc105_bad_name(text) from public, anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  base text;
  uname text;
  shown text;
  n int := 0;
begin
  base := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'user'), '[^a-zA-Z0-9_]', '', 'g'));
  if public.wc105_bad_name(base) then base := 'user' || substr(md5(new.id::text), 1, 6); end if;
  if char_length(base) < 3 then base := base || 'user'; end if;
  base := left(base, 20);
  uname := base;
  while exists (select 1 from public.profiles where username = uname) loop
    n := n + 1;
    uname := base || n::text;
  end loop;
  shown := left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', uname), 50);
  if public.wc105_bad_name(shown) then shown := uname; end if;
  insert into public.profiles (id, username, display_name, avatar_url)
  values (new.id, uname, shown, new.raw_user_meta_data->>'avatar_url');
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $function$;
