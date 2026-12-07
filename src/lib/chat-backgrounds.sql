-- NOT APPLIED by this branch. The owner applies it to the Supabase project behind the Cloudflare Worker
-- (the repo's AGENTS.md Lovable rule does not apply: the owner does not use Lovable).
-- Review and test in an isolated Supabase project before applying.
-- Personal chat backgrounds: one private row per (user, conversation).
-- chat_id has no foreign key because the conversations table is not defined in
-- this repository; add one to the real chats table with ON DELETE CASCADE.
-- Membership is enforced by src/lib/chat-backgrounds.functions.ts (via wc6_inbox).
create table public.wc_chat_backgrounds (
  user_id uuid not null references public.profiles(id) on delete cascade,
  chat_id uuid not null,
  photo_path text not null
    check (photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
           and split_part(photo_path, '/', 1) = user_id::text),
  updated_at timestamptz not null default now(),
  primary key (user_id, chat_id)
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

-- ===== Group profile pictures and moderator roles (NOT APPLIED) =====
-- Same rules: review, test in an isolated project or Supabase branch, then apply.
-- chat_id again has no foreign key; reference the real chats table with ON DELETE CASCADE.
-- REQUIRED BEFORE USE: (1) backfill one 'owner' row per existing group from the chat's creator,
-- (2) make wc61_create_group insert the creator's 'owner' row. Until then groups have no owner:
-- members can change the picture (default setting) and nobody can manage moderators.
create table public.wc_group_roles (
  chat_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'moderator')),
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create unique index wc_group_roles_one_owner on public.wc_group_roles (chat_id) where role = 'owner';
create table public.wc_group_settings (
  chat_id uuid primary key,
  members_can_change_picture boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.wc_group_pictures (
  chat_id uuid primary key,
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
-- Uploads only into the uploader's own folder; authorization to use the file as the group's
-- picture is enforced (with moderation) by src/lib/group-pictures.functions.ts. No select policy.
create policy group_picture_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'group-pictures'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|gif)$'
);
