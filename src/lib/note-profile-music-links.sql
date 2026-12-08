-- SoundCloud / Spotify links on notes and profiles. Applied to production as wc66_note_and_profile_music_links.
alter table public.wc_inbox_notes add column if not exists music_link text check (music_link is null or (char_length(music_link) <= 300 and music_link ~ '^https://'));

create table if not exists public.wc66_profile_music_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('soundcloud', 'spotify')),
  url text not null check (char_length(url) <= 300 and url ~ '^https://'),
  updated_at timestamptz not null default now()
);
alter table public.wc66_profile_music_links enable row level security;
revoke all on public.wc66_profile_music_links from public, anon, authenticated;
grant select, insert, update, delete on public.wc66_profile_music_links to service_role;
