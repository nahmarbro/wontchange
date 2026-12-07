-- Fit of the week ranking. Called only by the server (service role); the app never exposes raw ratings.
create or replace function public.wc65_fit_ranking(p_from timestamptz, p_to timestamptz, p_limit integer default 10)
returns table (post_id uuid, author_id uuid, average numeric, total bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $fn$
  select p.id, p.user_id, round(avg(r.score)::numeric, 2), count(*)
  from public.posts p
  join public.wc3_ratings r on r.post_id = p.id::text and r.user_id <> p.user_id
  where p.status = 'published' and p.kind = 'post' and p.expires_at is null
    and p.created_at >= p_from and p.created_at < p_to
  group by p.id, p.user_id, p.created_at
  having count(*) >= 3
  order by avg(r.score) desc, count(*) desc, p.created_at asc
  limit greatest(1, least(coalesce(p_limit, 10), 25))
$fn$;
revoke all on function public.wc65_fit_ranking(timestamptz, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.wc65_fit_ranking(timestamptz, timestamptz, integer) to service_role;
