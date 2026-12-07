-- APPLIED to production on 2026-12-07 (migration wc_chat_backgrounds_and_group_pictures) with the owner's approval. Kept here for review/reference.
-- It targets the Supabase project behind the Cloudflare Worker
-- (the repo's AGENTS.md Lovable rule does not apply: the owner does not use Lovable).
-- Checked against the live schema (read-only): public.profiles(id), public.wc3_chats(id, creator_id, kind),
-- public.wc3_members, the existing note-photos bucket and its note_photo_upload policy. Also run on a
-- scratch Postgres 16 with stand-in tables (see AI_HANDOFF.md). The group creator is wc3_chats.creator_id,
-- so no owner rows or backfill are needed. Membership is checked in the server functions via wc6_inbox().
-- Review and test in an isolated project before applying to production.

-- ===== Chat backgrounds: ONE shared row per conversation (user_id = member who set it) =====
-- Production note: originally created with primary key (user_id, chat_id); migrated on 2026-12-07
-- (wc_chat_backgrounds_shared_per_chat) to primary key (chat_id) so everyone in a chat sees the same background.
create table public.wc_chat_backgrounds (
  user_id uuid not null references public.profiles(id) on delete cascade,
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  photo_path text not null
    check (photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
           and split_part(photo_path, '/', 1) = user_id::text),
  updated_at timestamptz not null default now(),
  primary key (chat_id)
);
alter table public.wc_chat_backgrounds enable row level security;
revoke all on public.wc_chat_backgrounds from public, anon, authenticated;
-- No client access at all: reads, review and writes go through server handlers.
grant select, insert, update, delete on public.wc_chat_backgrounds to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-backgrounds', 'chat-backgrounds', false, 2097152, array['image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;
-- Uploads only into the member's own folder, never overwritten. There is no select
-- policy: pictures are read through short-lived signed URLs after moderation.
create policy chat_background_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'chat-backgrounds'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
);

-- ===== Group profile pictures and moderators =====
-- The creator (wc3_chats.creator_id) controls permissions and grants moderators.
create table public.wc_group_roles (
  chat_id uuid not null references public.wc3_chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role = 'moderator'),
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create table public.wc_group_settings (
  chat_id uuid primary key references public.wc3_chats(id) on delete cascade,
  members_can_change_picture boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.wc_group_pictures (
  chat_id uuid primary key references public.wc3_chats(id) on delete cascade,
  photo_path text not null check (photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.wc_group_roles enable row level security;
alter table public.wc_group_settings enable row level security;
alter table public.wc_group_pictures enable row level security;
revoke all on public.wc_group_roles, public.wc_group_settings, public.wc_group_pictures from public, anon, authenticated;
grant select, insert, update, delete on public.wc_group_roles, public.wc_group_settings, public.wc_group_pictures to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-pictures', 'group-pictures', false, 2097152, array['image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;
-- Uploads only into the uploader's own folder; permission to use the file as the group's picture
-- is enforced (with moderation) by src/lib/group-pictures.functions.ts. No select policy.
create policy group_picture_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'group-pictures'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
);
