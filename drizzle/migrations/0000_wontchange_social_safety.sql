create type public.app_role as enum ('admin', 'moderator', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create or replace function public.is_staff(_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role in ('admin','moderator')) $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default '',
  bio text not null default '' check (char_length(bio) <= 280),
  avatar_url text,
  verified boolean not null default false,
  suspended boolean not null default false,
  theme_bg text not null default '#111111',
  theme_fg text not null default '#f5f5f5',
  theme_accent text not null default '#4da3ff',
  theme_card text not null default '#1c1c1c',
  background_path text,
  music_path text,
  music_title text not null default '',
  music_status text not null default 'none' check (music_status in ('none','approved','pending','removed')),
  created_at timestamptz not null default now()
);
grant select on public.profiles to anon, authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Profiles are public" on public.profiles for select to anon, authenticated using (true);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  base text;
  uname text;
  n int := 0;
begin
  base := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'user'), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base) < 3 then base := base || 'user'; end if;
  base := left(base, 20);
  uname := base;
  while exists (select 1 from public.profiles where username = uname) loop
    n := n + 1;
    uname := base || n::text;
  end loop;
  insert into public.profiles (id, username, display_name, avatar_url)
  values (new.id, uname,
          left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', uname), 50),
          new.raw_user_meta_data->>'avatar_url');
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'post' check (kind in ('post','story')),
  caption text not null default '' check (char_length(caption) <= 2200),
  media_path text,
  media_type text check (media_type in ('image','video')),
  music_path text,
  music_title text not null default '',
  hashtags text[] not null default '{}',
  status text not null default 'pending' check (status in ('published','pending','removed')),
  moderation_note text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create index posts_feed_idx on public.posts (status, created_at desc);
create index posts_user_idx on public.posts (user_id, created_at desc);
create index posts_tags_idx on public.posts using gin (hashtags);
grant select on public.posts to anon, authenticated;
grant delete on public.posts to authenticated;
grant all on public.posts to service_role;
alter table public.posts enable row level security;
create policy "Published posts are public" on public.posts for select to anon, authenticated using (status = 'published');
create policy "Owners see own posts" on public.posts for select to authenticated using (auth.uid() = user_id);
create policy "Staff see all posts" on public.posts for select to authenticated using (public.is_staff(auth.uid()));
create policy "Owners delete own posts" on public.posts for delete to authenticated using (auth.uid() = user_id);
create policy "Staff delete posts" on public.posts for delete to authenticated using (public.is_staff(auth.uid()));

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null,
  post_id uuid references public.posts(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.reports to authenticated;
grant all on public.reports to service_role;
alter table public.reports enable row level security;
create policy "Members file reports" on public.reports for insert to authenticated with check (auth.uid() = reporter_id);
create policy "Staff read reports" on public.reports for select to authenticated using (public.is_staff(auth.uid()));
create policy "Staff resolve reports" on public.reports for update to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));

create table public.moderation_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  post_id uuid references public.posts(id) on delete set null,
  source text not null default 'post',
  categories text[] not null default '{}',
  severity text not null check (severity in ('low','high','critical')),
  reason text not null default '',
  excerpt text not null default '',
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index moderation_flags_user_idx on public.moderation_flags (user_id, created_at desc);
grant select, update on public.moderation_flags to authenticated;
grant all on public.moderation_flags to service_role;
alter table public.moderation_flags enable row level security;
create policy "Staff read flags" on public.moderation_flags for select to authenticated using (public.is_staff(auth.uid()));
create policy "Staff resolve flags" on public.moderation_flags for update to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));

-- Avatars & profile backgrounds: anyone may view; users write in their own folder
create policy "Avatars are viewable" on storage.objects for select using (bucket_id = 'avatars');
create policy "Users upload own avatar" on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users update own avatar" on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own avatar" on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Post media: only the owner can read raw files; everyone else gets links made after safety checks
create policy "Users read own media" on storage.objects for select to authenticated using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users upload own media" on storage.objects for insert to authenticated with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own media" on storage.objects for delete to authenticated using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);