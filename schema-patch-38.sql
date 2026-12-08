-- Patch 38: stop the public (logged-out visitors) reading driver profiles.
-- "profiles select driver names" allowed anyone with the public anon key to
-- read every column of every driver row (name, phone, documents status ...).
-- Logged-in customers, drivers and admins keep the same access as before.
drop policy if exists "profiles select driver names" on profiles;
create policy "profiles select driver names" on profiles
  for select to authenticated using (role = 'driver');
