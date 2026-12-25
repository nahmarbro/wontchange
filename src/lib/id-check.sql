-- ID checks in the states that ask for them (src/lib/id-check.ts). Runs after adults.sql. Additive: one table.
-- Only the result is kept: no name, birth date, ID number, picture or state. Stripe does the check.
create table if not exists public.wc103_ids (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  session text check (session is null or session ~ '^vs_[A-Za-z0-9_]{8,200}$'),
  passed boolean not null default false,
  -- Each check costs money, so there are only a few a day.
  tries smallint not null default 0,
  tried_on date not null default current_date,
  updated_at timestamptz not null default now()
);
alter table public.wc103_ids enable row level security;
revoke all on public.wc103_ids from public, anon, authenticated;
grant all on public.wc103_ids to service_role;
