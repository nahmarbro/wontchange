-- Album covers for songs in the music library. One per song.
-- Everybody can see them. Nobody can write one from a browser: the server checks the picture first, then saves it.
create table if not exists public.wc85_track_covers (
  track_id uuid primary key references public.wc3_tracks(id) on delete cascade,
  path text not null check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  added_by uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists wc85_track_covers_added_by on public.wc85_track_covers (added_by);
alter table public.wc85_track_covers enable row level security;
revoke all on public.wc85_track_covers from public, anon, authenticated;
grant select on public.wc85_track_covers to anon, authenticated;
grant all on public.wc85_track_covers to service_role;
drop policy if exists wc85_covers_read on public.wc85_track_covers;
create policy wc85_covers_read on public.wc85_track_covers for select to anon, authenticated using (true);

-- Public to look at, with no upload rule on purpose: only the server puts pictures here.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('track-covers', 'track-covers', true, 524288, array['image/jpeg'])
on conflict (id) do nothing;
