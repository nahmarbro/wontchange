-- SoundCloud / Spotify song links on posts and stories. Applied to production as wc65_post_music_links.
-- Written and read only by the server (service role); people never touch the table directly.
create table if not exists public.wc65_post_music_links (
  post_id uuid primary key references public.posts(id) on delete cascade,
  provider text not null check (provider in ('soundcloud', 'spotify')),
  url text not null check (char_length(url) <= 300 and url ~ '^https://'),
  created_at timestamptz not null default now()
);
alter table public.wc65_post_music_links enable row level security;
revoke all on public.wc65_post_music_links from public, anon, authenticated;
grant select, insert, update, delete on public.wc65_post_music_links to service_role;
