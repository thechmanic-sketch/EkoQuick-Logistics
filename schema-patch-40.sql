-- Patch 40: security lock-down (audit 8 Dec 2026).
-- Closes: self-promotion to admin, public driver profiles, customer-set
-- prices, drivers editing pay, delivery codes visible to drivers, faked
-- store totals, anyone-can-notify-anyone, and role injection at signup.
-- Safe to run more than once.

-- ---------------------------------------------------------------------
-- 0. Helper: trusted server functions set eq.internal for one transaction
--    so the protection triggers below let their own updates through.
-- ---------------------------------------------------------------------
create or replace function eq_internal() returns boolean
language sql stable as $$
  select coalesce(current_setting('eq.internal', true), '') = 'on';
$$;

-- ---------------------------------------------------------------------
-- 1. Signup can no longer ask for the admin role.
-- ---------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted text := coalesce(new.raw_user_meta_data->>'role', 'customer');
begin
  if wanted not in ('customer', 'driver', 'supplier') then
    wanted := 'customer';
  end if;
  insert into profiles (id, role, full_name, username, email, phone, vehicle_class)
  values (
    new.id,
    wanted,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'username',
    new.email,
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'vehicle_class'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Users can edit their own profile, but not the fields that grant
--    power: role, staff role, approval, account status, document checks.
-- ---------------------------------------------------------------------
alter table profiles alter column staff_role set default 'read_only';
update profiles set staff_role = 'read_only' where role <> 'admin' and staff_role <> 'read_only';

create or replace function protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or eq_internal() or is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role not in ('customer', 'driver', 'supplier') then new.role := 'customer'; end if;
    new.staff_role := 'read_only';
    new.verification_status := 'pending';
    new.account_status := 'active';
    new.documents_verified_by := null;
    new.documents_verified_at := null;
    return new;
  end if;

  new.role := old.role;
  new.staff_role := old.staff_role;
  new.account_status := old.account_status;
  new.documents_verified_by := old.documents_verified_by;
  new.documents_verified_at := old.documents_verified_at;
  new.documents_rejected_reason := old.documents_rejected_reason;

  -- Re-submitting documents puts you back to pending; only admin approves,
  -- unless admin has switched manual driver approval off.
  if new.verification_status is distinct from old.verification_status then
    if new.verification_status = 'pending' then
      null;
    elsif new.verification_status = 'approved'
      and old.verification_status = 'pending'
      and old.role = 'driver'
      and coalesce((select value from settings where key = 'driver_manual_approval'), 'true') = 'false' then
      null;
    else
      new.verification_status := old.verification_status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_fields on profiles;
create trigger trg_protect_profile_fields
  before insert or update on profiles
  for each row execute function protect_profile_fields();

-- ---------------------------------------------------------------------
-- 3. Profiles are private again. Other people only see a safe "card":
--    name, photo and vehicle for drivers; phone and live position only for
--    the people on a job together.
-- ---------------------------------------------------------------------
drop policy if exists "profiles select driver names" on profiles;

create or replace view profile_cards as
with linked as (
  select p.id,
         (p.id = auth.uid() or is_admin() or exists (
            select 1 from jobs j
            where (j.customer_id = auth.uid() and j.driver_id = p.id)
               or (j.driver_id = auth.uid() and j.customer_id = p.id)
         )) as is_linked
  from profiles p
)
select p.id, p.role, p.full_name, p.avatar_url, p.vehicle_class,
       p.vehicle_make, p.vehicle_model, p.vehicle_color,
       case when l.is_linked then p.phone end as phone,
       case when l.is_linked then p.registration_number end as registration_number,
       case when l.is_linked then p.last_lat end as last_lat,
       case when l.is_linked then p.last_lng end as last_lng,
       case when l.is_linked then p.is_online end as is_online,
       case when l.is_linked then p.last_seen_at end as last_seen_at
from profiles p
join linked l on l.id = p.id
where l.is_linked
   or (p.role = 'driver' and p.verification_status = 'approved' and p.account_status = 'active');

grant select on profile_cards to anon, authenticated;

-- Approved, online drivers near a point, positions rounded to ~100 m and
-- no names, for the "drivers nearby" dots while an order waits.
create or replace function nearby_drivers(p_lat double precision, p_lng double precision)
returns table (lat double precision, lng double precision, vehicle_class text)
language sql stable security definer set search_path = public as $$
  select round(last_lat::numeric, 3)::double precision,
         round(last_lng::numeric, 3)::double precision,
         vehicle_class
  from profiles
  where role = 'driver' and is_online and verification_status = 'approved'
    and account_status = 'active'
    and last_seen_at > now() - interval '15 minutes'
    and last_lat is not null and last_lng is not null
    and auth.uid() is not null
    and 6371 * 2 * asin(sqrt(
          power(sin(radians(last_lat - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(last_lat)) * power(sin(radians(last_lng - p_lng) / 2), 2)
        )) <= 25
  limit 30;
$$;
grant execute on function nearby_drivers(double precision, double precision) to authenticated;

-- Referral links look up the referrer by code without reading profiles.
create or replace function referrer_by_code(p_code text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where referral_code = p_code limit 1;
$$;
grant execute on function referrer_by_code(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Pickup and delivery codes move to their own table the driver can't
--    read. Drivers confirm a code through confirm_pickup/confirm_delivery,
--    which check it inside the database and allow 5 tries.
-- ---------------------------------------------------------------------
create table if not exists job_codes (
  job_id uuid primary key references jobs (id) on delete cascade,
  collection_code text,
  delivery_code text,
  pickup_attempts int not null default 0,
  delivery_attempts int not null default 0
);
alter table job_codes enable row level security;

drop policy if exists "job_codes customer or admin read" on job_codes;
create policy "job_codes customer or admin read" on job_codes
  for select using (
    is_admin() or exists (select 1 from jobs j where j.id = job_codes.job_id and j.customer_id = auth.uid())
  );

insert into job_codes (job_id, collection_code, delivery_code)
select id, collection_code, delivery_code from jobs
where (collection_code is not null or delivery_code is not null)
on conflict (job_id) do update
  set collection_code = coalesce(excluded.collection_code, job_codes.collection_code),
      delivery_code = coalesce(excluded.delivery_code, job_codes.delivery_code);

create or replace function stash_job_codes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.collection_code is null and new.delivery_code is null then
    return new;
  end if;
  insert into job_codes (job_id, collection_code, delivery_code)
  values (new.id, new.collection_code, new.delivery_code)
  on conflict (job_id) do update
    set collection_code = coalesce(excluded.collection_code, job_codes.collection_code),
        delivery_code = coalesce(excluded.delivery_code, job_codes.delivery_code);
  perform set_config('eq.internal', 'on', true);
  update jobs set collection_code = null, delivery_code = null where id = new.id;
  perform set_config('eq.internal', '', true);
  return new;
end;
$$;

drop trigger if exists trg_stash_job_codes on jobs;
create trigger trg_stash_job_codes
  after insert or update of collection_code, delivery_code on jobs
  for each row execute function stash_job_codes();

-- Clears codes already in jobs (fires the trigger above, which is a no-op
-- once both are null).
select set_config('eq.internal', 'on', true);
update jobs set collection_code = null, delivery_code = null
where collection_code is not null or delivery_code is not null;
select set_config('eq.internal', '', true);

create or replace function confirm_pickup(p_job uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  c job_codes%rowtype;
begin
  select * into j from jobs where id = p_job;
  if not found or j.driver_id is distinct from auth.uid() then return 'not_your_job'; end if;
  if j.status <> 'to_pickup' then return 'wrong_status'; end if;
  select * into c from job_codes where job_id = p_job for update;
  if found and c.collection_code is not null then
    if c.pickup_attempts >= 5 then return 'locked'; end if;
    if trim(coalesce(p_code, '')) <> c.collection_code then
      update job_codes set pickup_attempts = pickup_attempts + 1 where job_id = p_job;
      return 'wrong_code';
    end if;
  end if;
  perform set_config('eq.internal', 'on', true);
  update jobs set status = 'to_dropoff', to_dropoff_at = now() where id = p_job;
  perform set_config('eq.internal', '', true);
  return 'ok';
end;
$$;

create or replace function confirm_delivery(p_job uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  j jobs%rowtype;
  c job_codes%rowtype;
begin
  select * into j from jobs where id = p_job;
  if not found or j.driver_id is distinct from auth.uid() then return 'not_your_job'; end if;
  if j.status <> 'to_dropoff' then return 'wrong_status'; end if;
  select * into c from job_codes where job_id = p_job for update;
  if found and c.delivery_code is not null then
    if c.delivery_attempts >= 5 then return 'locked'; end if;
    if trim(coalesce(p_code, '')) <> c.delivery_code then
      update job_codes set delivery_attempts = delivery_attempts + 1 where job_id = p_job;
      return 'wrong_code';
    end if;
  end if;
  perform set_config('eq.internal', 'on', true);
  update jobs set status = 'delivered', delivered_at = now(),
         payment_status = case when payment_method = 'cash' then 'paid' else payment_status end
  where id = p_job;
  perform set_config('eq.internal', '', true);
  return 'ok';
end;
$$;

grant execute on function confirm_pickup(uuid, text) to authenticated;
grant execute on function confirm_delivery(uuid, text) to authenticated;

-- Public tracking (tracking number only) no longer returns the codes or
-- the price: anyone who knows a tracking number, including the driver,
-- could otherwise read the delivery code there.
drop function if exists public_track_job(text);
create function public_track_job(p_tracking_number text)
returns table (
  status text, vehicle text, pickup text, dropoff text, distance numeric, duration text,
  quote numeric, delivery_type text, driver_name text, driver_vehicle_make text,
  driver_vehicle_model text, driver_lat double precision, driver_lng double precision,
  collection_code text, delivery_code text, assigned_at timestamptz, to_pickup_at timestamptz,
  to_dropoff_at timestamptz, delivered_at timestamptz, cancelled_at timestamptz,
  scheduled_at timestamptz, created_at timestamptz
)
security definer set search_path = public
as $$
  select j.status, j.vehicle, j.pickup, j.dropoff, j.distance, j.duration,
         null::numeric, j.delivery_type,
         split_part(p.full_name, ' ', 1), p.vehicle_make, p.vehicle_model,
         j.driver_lat, j.driver_lng, null::text, null::text,
         j.assigned_at, j.to_pickup_at, j.to_dropoff_at, j.delivered_at, j.cancelled_at, j.scheduled_at, j.created_at
  from jobs j
  left join profiles p on p.id = j.driver_id
  where j.tracking_number = upper(trim(p_tracking_number))
  limit 1;
$$ language sql;
grant execute on function public_track_job(text) to anon, authenticated;

drop function if exists public_track_job(text, text);

-- ---------------------------------------------------------------------
-- 5. Jobs: the database sets the rules, not the browser.
--    New jobs start pending with no driver, and the price must be at least
--    the published tariff for the straight-line distance.
--    Customers may only add a rating; drivers can't touch money, codes,
--    payment status, or mark pickup/delivery without the code.
-- ---------------------------------------------------------------------
create or replace function check_new_job() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v pricing_vehicles%rowtype;
  km numeric := 0;
  tariff numeric;
  pct_off numeric := 0;
  fixed_off numeric := 0;
begin
  if auth.uid() is null or eq_internal() or is_admin() then
    return new;
  end if;

  new.status := 'pending';
  new.driver_id := null;
  new.payment_status := 'pending';
  new.assigned_at := null;
  new.to_pickup_at := null;
  new.to_dropoff_at := null;
  new.delivered_at := null;
  new.rating := null;

  select * into v from pricing_vehicles where vehicle_id = new.vehicle and status = 'active';
  if not found then
    raise exception 'Unknown vehicle';
  end if;

  if new.pickup_lat is not null and new.dropoff_lat is not null then
    km := 6371 * 2 * asin(sqrt(
            power(sin(radians(new.dropoff_lat - new.pickup_lat) / 2), 2) +
            cos(radians(new.pickup_lat)) * cos(radians(new.dropoff_lat)) *
            power(sin(radians(new.dropoff_lng - new.pickup_lng) / 2), 2)));
  end if;
  tariff := greatest(coalesce(v.minimum_fare, v.base_fare), v.base_fare + v.price_per_km * km);

  -- Allow for the biggest active promo or this customer's corporate rate.
  select coalesce(max(case when discount_type = 'percentage' then discount_value
                           when discount_type = 'free_delivery' then 100 end), 0),
         coalesce(max(case when discount_type = 'fixed' then discount_value end), 0)
    into pct_off, fixed_off
  from pricing_promotions
  where active and (expires_at is null or expires_at > now())
    and (max_uses is null or uses_count < max_uses);
  pct_off := greatest(pct_off, coalesce((select max(discount_pct) from pricing_corporate_discounts
                                         where active and customer_id = new.customer_id), 0));

  -- 15% slack for fuel-price adjustment and rounding.
  if coalesce(new.quote, 0) < tariff * 0.85 * (1 - least(pct_off, 100) / 100) - fixed_off - 1 then
    raise exception 'Price check failed — please refresh the quote and try again.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_new_job on jobs;
create trigger trg_check_new_job
  before insert on jobs
  for each row execute function check_new_job();

create or replace function protect_job_fields() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  customer_allowed text[] := array['rating', 'rating_comment', 'rating_professionalism',
    'rating_communication', 'rating_speed', 'rating_parcel_condition',
    'review_edited_at', 'review_image_url', 'updated_at'];
begin
  if me is null or eq_internal() or is_admin() then
    return new;
  end if;

  if me = old.driver_id then
    if new.customer_id is distinct from old.customer_id
      or new.quote is distinct from old.quote
      or new.pricing_breakdown is distinct from old.pricing_breakdown
      or new.vehicle is distinct from old.vehicle
      or new.distance is distinct from old.distance
      or new.payment_method is distinct from old.payment_method
      or new.payment_status is distinct from old.payment_status
      or new.tracking_number is distinct from old.tracking_number
      or new.delivered_at is distinct from old.delivered_at
      or new.rating is distinct from old.rating
      or new.collection_code is distinct from old.collection_code
      or new.delivery_code is distinct from old.delivery_code then
      raise exception 'Drivers cannot change the price, payment, codes or rating of a job.';
    end if;
    if new.status is distinct from old.status then
      if not (
           (old.status = 'offered' and new.status = 'to_pickup')
        or (old.status in ('offered', 'to_pickup') and new.status = 'pending' and new.driver_id is null)
      ) then
        raise exception 'Use the pickup or delivery code to move this job on.';
      end if;
    end if;
    if new.driver_id is distinct from old.driver_id and new.driver_id is not null then
      raise exception 'Drivers cannot hand a job to someone else.';
    end if;
    return new;
  end if;

  if me = old.customer_id then
    if (to_jsonb(new) - customer_allowed) is distinct from (to_jsonb(old) - customer_allowed) then
      raise exception 'You can only rate this delivery. Contact support to change anything else.';
    end if;
    if old.status <> 'delivered' and new.rating is distinct from old.rating then
      raise exception 'You can rate the driver once the delivery is complete.';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_job_fields on jobs;
create trigger trg_protect_job_fields
  before update on jobs
  for each row execute function protect_job_fields();

-- ---------------------------------------------------------------------
-- 6. Store orders: prices come from the products table, the subtotal is
--    worked out by the database, and the platform fee can't be changed.
-- ---------------------------------------------------------------------
create or replace function check_order_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pr products%rowtype;
  so store_orders%rowtype;
begin
  if auth.uid() is null or eq_internal() or is_admin() then
    return new;
  end if;
  select * into so from store_orders where id = new.store_order_id;
  select * into pr from products where id = new.product_id;
  if not found or pr.supplier_id <> so.supplier_id or pr.approval_status <> 'approved' or not pr.active then
    raise exception 'That product is not available from this store.';
  end if;
  if coalesce(new.qty, 0) < 1 then
    raise exception 'Quantity must be at least 1.';
  end if;
  new.unit_price := pr.price;
  new.title := pr.title;
  return new;
end;
$$;

drop trigger if exists trg_check_order_item on order_items;
create trigger trg_check_order_item
  before insert on order_items
  for each row execute function check_order_item();

create or replace function recalc_store_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('eq.internal', 'on', true);
  update store_orders so
     set subtotal = coalesce((select sum(oi.qty * oi.unit_price) from order_items oi where oi.store_order_id = so.id), 0)
   where so.id = new.store_order_id;
  perform set_config('eq.internal', '', true);
  return null;
end;
$$;

drop trigger if exists trg_recalc_store_order on order_items;
create trigger trg_recalc_store_order
  after insert on order_items
  for each row execute function recalc_store_order();

create or replace function check_new_store_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or eq_internal() or is_admin() then
    return new;
  end if;
  new.platform_fee := 2;
  new.status := 'pending';
  new.subtotal := 0; -- filled in from the order items
  return new;
end;
$$;

drop trigger if exists trg_check_new_store_order on store_orders;
create trigger trg_check_new_store_order
  before insert on store_orders
  for each row execute function check_new_store_order();

-- Stock goes down when an order is placed (customers can't edit products,
-- so the old browser-side update never worked).
create or replace function take_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update products set stock_count = greatest(0, stock_count - new.qty) where id = new.product_id;
  return null;
end;
$$;

drop trigger if exists trg_take_stock on order_items;
create trigger trg_take_stock
  after insert on order_items
  for each row execute function take_stock();

-- ---------------------------------------------------------------------
-- 7. Only admin (and the database's own triggers) create notifications.
-- ---------------------------------------------------------------------
drop policy if exists "notifications insert any authenticated" on notifications;
drop policy if exists "notifications insert admin" on notifications;
create policy "notifications insert admin" on notifications
  for insert with check (is_admin());
