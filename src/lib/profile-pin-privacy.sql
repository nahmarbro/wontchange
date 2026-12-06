-- Review and apply in an isolated Supabase environment before release.
-- A restrictive policy intersects the older permissive rules for pin reads.
drop policy if exists wc_pin_visibility_guard on public.profile_pins;
create policy wc_pin_visibility_guard on public.profile_pins
as restrictive for select to anon, authenticated
using (
  public.wc6_pin_visible(user_id)
  and (
    (select auth.uid()) is null
    or (select auth.uid()) = user_id
    or not public.wc3_are_blocked((select auth.uid()), user_id)
  )
);
