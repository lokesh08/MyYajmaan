-- Security lockdown: the public Supabase "anon" key ships to every browser
-- (it's in the frontend bundle for the password-reset flow), and anyone
-- holding it can call Supabase's REST API directly, skipping the FastAPI
-- backend and all of its permission checks. Before this migration:
--
--   * 20 tables had Row Level Security switched OFF, and anon/authenticated
--     could SELECT several of them -- including `users` (names, emails,
--     phones, roles), `refresh_tokens`, `payment_sessions`, `referrals` and
--     `audit_logs`. On Supabase Cloud, where new tables are granted to
--     anon/authenticated by default, RLS-off tables can also be written.
--   * `pandits` was readable column-for-column by anon (policy
--     pandits_select_public), exposing home address, exact location, date
--     of birth and the Aadhaar fields.
--   * `bookings` let a signed-in user INSERT rows for themselves directly
--     (policy bookings_insert_owner), bypassing the backend's payment check.
--
-- The app never needs any of that: every data read and write goes through
-- the backend, which uses the service-role key (that role bypasses RLS and
-- is not affected by anything below). So anon and authenticated get no
-- table access at all; Supabase Auth (login, password reset) is a separate
-- service and keeps working.
--
-- Safe to re-run.

-- 1. Row Level Security on every table in `public`. A table with RLS on
--    and no policy for a role returns nothing to that role.
do $$
declare
  t regclass;
begin
  for t in
    select c.oid::regclass
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('alter table %s enable row level security', t);
  end loop;
end $$;

-- 2. Policies that let the browser-facing roles read or write directly.
--    The backend (service role) is unaffected by RLS, so dropping these
--    changes nothing for the app.
drop policy if exists bookings_insert_owner on public.bookings;
drop policy if exists bookings_select_owner on public.bookings;
drop policy if exists bookings_admin_select_update_delete on public.bookings;
drop policy if exists pandits_select_public on public.pandits;
drop policy if exists pandits_select_owner_or_admin on public.pandits;
drop policy if exists pandits_insert_owner on public.pandits;
drop policy if exists pandits_update_owner_or_admin on public.pandits;
drop policy if exists timeslots_select_public on public.timeslots;
drop policy if exists timeslots_manage_owner on public.timeslots;
drop policy if exists cities_public_read on public.cities;

-- 3. No table, view, or sequence privileges for the public roles.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Tables created by later migrations (run as `postgres`) don't pick up
-- the Supabase default grants to anon/authenticated either.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- 4. Make sure the backend's role still has full access (it bypasses RLS,
--    but table privileges still apply to it).
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
