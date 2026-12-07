-- Permanent record of each Fit of the week winner (one row per Monday-to-Sunday week, UTC).
-- Written and read only by the server (service role); clients never touch it directly.
create table public.wc65_fit_wins (
  week_start date primary key check (extract(isodow from week_start) = 1),
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete set null,
  average numeric(4,2) not null,
  total integer not null check (total >= 3),
  created_at timestamptz not null default now()
);
create index wc65_fit_wins_user on public.wc65_fit_wins (user_id, week_start desc);
alter table public.wc65_fit_wins enable row level security;
revoke all on public.wc65_fit_wins from public, anon, authenticated;
grant select, insert, update, delete on public.wc65_fit_wins to service_role;
