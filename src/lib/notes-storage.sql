-- Review and test in an isolated database before applying.
create table public.wc_inbox_notes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 120),
  audience text not null check (audience in ('self','contacts')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  check (expires_at = created_at + interval '24 hours')
);
alter table public.wc_inbox_notes enable row level security;
revoke all on public.wc_inbox_notes from public, anon, authenticated;
grant select, delete on public.wc_inbox_notes to authenticated;
grant select, insert, update, delete on public.wc_inbox_notes to service_role;
create policy notes_read_own on public.wc_inbox_notes for select to authenticated
using (user_id = (select auth.uid()) and expires_at > now());
create policy notes_delete_own on public.wc_inbox_notes for delete to authenticated
using (user_id = (select auth.uid()));
-- Contact visibility and publication must go through authenticated server
-- handlers that verify active profiles, blocking, audience and moderation.
-- No client insert/update or cross-account reads are granted.
