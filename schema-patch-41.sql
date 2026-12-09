-- Patch 41: technical fixes from the 8 Dec 2026 audit.
-- Driver job board, chat (read receipts, pins, delete-for-me), shop names,
-- login lookup removed, risky listings hidden, product photos (patch 39),
-- and a switched-off new-driver commission campaign. Safe to run twice.
-- Needs patch 40 (eq_internal) first.

-- ---------------------------------------------------------------------
-- 1. Driver job board. Approved, online drivers see open jobs for their
--    vehicle (without the sender's or receiver's names and phone numbers)
--    and claim one in a single step, so two drivers can't take the same job.
-- ---------------------------------------------------------------------
create or replace function open_jobs() returns setof jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(j) - array['customer_id', 'customer_phone', 'sender_name', 'sender_email',
           'pickup_contact_name', 'pickup_contact_phone', 'receiver_name', 'receiver_phone',
           'receiver_email', 'collection_code', 'delivery_code', 'eft_proof_url']
  from jobs j
  join profiles me on me.id = auth.uid()
  where me.role = 'driver' and me.verification_status = 'approved'
    and me.account_status = 'active' and me.is_online
    and j.status = 'pending' and j.driver_id is null
    and j.vehicle = me.vehicle_class
    and (j.scheduled_at is null or j.scheduled_at <= now() + interval '30 minutes')
  order by j.created_at desc
  limit 50;
$$;
grant execute on function open_jobs() to authenticated;

create or replace function claim_job(p_job uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  me profiles%rowtype;
  j jobs%rowtype;
  max_active int := coalesce(nullif((select value from settings where key = 'driver_max_active_jobs'), '')::int, 1);
begin
  select * into me from profiles where id = auth.uid();
  if not found or me.role <> 'driver' then return 'not_driver'; end if;
  if me.verification_status <> 'approved' then return 'not_approved'; end if;
  if me.account_status <> 'active' then return 'not_active'; end if;
  if not me.is_online then return 'offline'; end if;
  if max_active > 0 and (select count(*) from jobs where driver_id = me.id and status in ('to_pickup', 'to_dropoff')) >= max_active then
    return 'busy';
  end if;
  select * into j from jobs where id = p_job for update;
  if not found or j.status <> 'pending' or j.driver_id is not null then return 'taken'; end if;
  if j.vehicle <> me.vehicle_class then return 'wrong_vehicle'; end if;
  perform set_config('eq.internal', 'on', true);
  update jobs set driver_id = me.id, status = 'to_pickup', assigned_at = now(), to_pickup_at = now(),
         driver_lat = coalesce(me.last_lat, driver_lat), driver_lng = coalesce(me.last_lng, driver_lng)
   where id = p_job;
  perform set_config('eq.internal', '', true);
  return 'ok';
end;
$$;
grant execute on function claim_job(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Chat. The receiver marks messages read; either person can pin; each
--    person can hide a message just for themselves.
-- ---------------------------------------------------------------------
alter table chat_messages add column if not exists hidden_for uuid[] not null default '{}';

create or replace function is_room_member(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (
    select 1 from chat_rooms r where r.id = p_room and (r.customer_id = auth.uid() or r.driver_id = auth.uid()));
$$;

create or replace function mark_room_read(p_room uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_room_member(p_room) then return 0; end if;
  update chat_messages set read_at = now()
   where room_id = p_room and read_at is null and sender_id is distinct from auth.uid();
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function toggle_message_pin(p_message uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare m chat_messages%rowtype;
begin
  select * into m from chat_messages where id = p_message;
  if not found or not is_room_member(m.room_id) then return null; end if;
  update chat_messages set pinned = not coalesce(pinned, false) where id = p_message;
  return not coalesce(m.pinned, false);
end;
$$;

create or replace function hide_message_for_me(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m chat_messages%rowtype;
begin
  select * into m from chat_messages where id = p_message;
  if not found or not is_room_member(m.room_id) then return; end if;
  update chat_messages set hidden_for = array_append(hidden_for, auth.uid())
   where id = p_message and not (auth.uid() = any(hidden_for));
end;
$$;

grant execute on function mark_room_read(uuid) to authenticated;
grant execute on function toggle_message_pin(uuid) to authenticated;
grant execute on function hide_message_for_me(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Shop names and pickup addresses for approved stores, public, so the
--    store shows the business name (not the owner's personal name) and
--    checkout knows where to collect from.
-- ---------------------------------------------------------------------
create or replace view shops as
select id, business_name, pickup_address, pickup_lat, pickup_lng
from supplier_details
where verification_status = 'approved';
grant select on shops to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Login no longer turns a username into an email for anyone who asks.
-- ---------------------------------------------------------------------
drop function if exists get_email_by_username(text);

-- ---------------------------------------------------------------------
-- 5. Store listings: real photos (patch 39) and hide the risky ones until
--    checked (lookalike branded earbuds, homemade food, raw meat).
-- ---------------------------------------------------------------------
update products set photo_url = 'img/products/live/snack-box.jpg'        where photo_url = 'https://picsum.photos/seed/eqstore1/400';
update products set photo_url = 'img/products/live/cold-drinks.jpg'      where photo_url = 'https://picsum.photos/seed/eqstore2/400';
update products set photo_url = 'img/products/live/braai-pack.jpg'       where photo_url = 'https://picsum.photos/seed/eqstore3/400';
update products set photo_url = 'img/products/live/cupcakes.jpg'         where photo_url = 'https://picsum.photos/seed/eqstore4/400';
update products set photo_url = 'img/products/live/bunny-chow.jpg'       where photo_url = 'https://picsum.photos/seed/eqstore5/400';
update products set photo_url = 'img/products/live/milk-tart.jpg'        where photo_url = 'https://picsum.photos/seed/eqstore6/400';
update products set photo_url = 'img/products/live/usb-charger.jpg'      where photo_url = 'https://picsum.photos/seed/eqstore7/400';
update products set photo_url = 'img/products/live/earbuds.jpg'          where photo_url = 'https://picsum.photos/seed/eqstore8/400';
update products set photo_url = 'img/products/live/screen-protector.jpg' where photo_url = 'https://picsum.photos/seed/eqstore9/400';

update products set active = false
where title ilike '%earbud%' or title ilike '%homemade%' or title ilike '%braai pack%' or title ilike '%boerewors%';

-- ---------------------------------------------------------------------
-- 6. New-driver commission campaign, switched OFF. When admin sets
--    new_driver_share_days above 0, drivers whose account is younger than
--    that many days keep new_driver_share (0.90 = 10% commission).
-- ---------------------------------------------------------------------
insert into settings (key, value) values ('new_driver_share_days', '0') on conflict (key) do nothing;
insert into settings (key, value) values ('new_driver_share', '0.90') on conflict (key) do nothing;
