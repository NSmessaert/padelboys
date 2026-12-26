-- Court booking: a night with 4 players can get a court booked.
--
-- The app never talks to the external booking tool. Players with booking rights
-- tap BOOK, which records a request here. A booking agent running on the admin's own machine
-- (outside this repo, with the admin's own sign-in) picks requests up
-- through the booking-agent Edge Function, books the court, and reports back.
-- The app only ever sees the outcome: status, court number, and when a court
-- is free (the availability row), never who else booked what.
--
-- Status flow:
--   requested        BOOK was tapped; the agent books it as soon as it can
--   queued           the agent saw it, but that week isn't bookable yet; it
--                    is booked when the week opens (Monday 00:00, two weeks out)
--   booked           booked on court 1 or 2 (court, external_booking_id set)
--   failed           couldn't be booked (message says why); nothing to undo
--   cancel_requested a booked court should be cancelled in the booking tool
--   cancelled        cancelled, before or after it was booked

-- ── Who may book ────────────────────────────────────────────────────────────
-- Booking happens in the admin's name, so the admin hands this right out.

alter table players add column can_book boolean not null default false;
update players set can_book = true where is_admin;

-- The admin can always book; set at sign-up alongside approval.
create or replace function approve_admin_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_admin then
    new.approved := true;
    new.can_book := true;
  end if;
  return new;
end;
$$;

create function current_player_can_book() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select can_book from players where user_id = auth.uid() and approved), false)
$$;

revoke execute on function current_player_can_book() from public, anon;
grant execute on function current_player_can_book() to authenticated;

create function set_player_can_book(p_player_id uuid, p_can_book boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not current_player_is_admin() then
    raise exception 'only the admin can hand out booking rights' using errcode = '42501';
  end if;
  update players set can_book = p_can_book where id = p_player_id and approved and not is_admin;
end;
$$;

revoke execute on function set_player_can_book(uuid, boolean) from public, anon;
grant execute on function set_player_can_book(uuid, boolean) to authenticated;

-- ── Booking requests ────────────────────────────────────────────────────────

create table court_bookings (
  id uuid primary key default gen_random_uuid(),
  -- set null, not cascade: a deleted night may still hold a booked court
  -- that the agent has to cancel (see the delete trigger below).
  night_id uuid references game_nights(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'requested'
    check (status in ('requested', 'queued', 'booked', 'failed', 'cancel_requested', 'cancelled')),
  court smallint check (court in (1, 2)),
  external_booking_id integer,
  message text,
  requested_by uuid references players(id) on delete set null,
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '120 minutes')
);

-- One live booking per night; failed and cancelled ones stay as history.
create unique index court_bookings_one_live_per_night on court_bookings (night_id)
  where status in ('requested', 'queued', 'booked', 'cancel_requested');

alter table court_bookings enable row level security;

create policy "players read court bookings" on court_bookings
  for select to authenticated
  using (current_player_id() is not null);

-- No insert/update/delete grants: clients go through the functions below,
-- and the agent writes through the booking-agent Edge Function (service role).
revoke all on court_bookings from anon, authenticated;
grant select on court_bookings to authenticated;
grant select, insert, update, delete on court_bookings to service_role;

alter publication supabase_realtime add table court_bookings;

-- ── Request and cancel ──────────────────────────────────────────────────────

create function request_court_booking(p_night_id uuid) returns court_bookings
language plpgsql security definer set search_path = public as $$
declare
  me uuid := current_player_id();
  n game_nights;
  joined int;
  ends timestamptz;
  result court_bookings;
begin
  if me is null or not current_player_can_book() then
    raise exception 'you can''t book courts' using errcode = '42501';
  end if;

  select * into n from game_nights where id = p_night_id for update;
  if not found then
    raise exception 'night not found' using errcode = 'P0002';
  end if;
  if n.status = 'finished' or n.starts_at <= now() then
    raise exception 'that night has already started' using errcode = '22023';
  end if;

  select count(*) into joined from night_players where night_id = p_night_id;
  if joined < 4 then
    raise exception 'a court is booked once 4 players have joined' using errcode = '22023';
  end if;

  -- Court bookings start on the hour or half hour and last at most 120
  -- minutes; a night without an end time, or a longer one, books 2 hours.
  if extract(minute from n.starts_at at time zone 'Europe/Brussels')::int not in (0, 30)
     or extract(second from n.starts_at)::int <> 0 then
    raise exception 'courts are booked from the hour or half hour' using errcode = '22023';
  end if;
  ends := n.ends_at;
  if ends is null or ends <= n.starts_at or ends - n.starts_at > interval '120 minutes' then
    ends := n.starts_at + interval '120 minutes';
  end if;

  if exists (select 1 from court_bookings
             where night_id = p_night_id
               and status in ('requested', 'queued', 'booked', 'cancel_requested')) then
    raise exception 'this night already has a court booking' using errcode = '23505';
  end if;

  insert into court_bookings (night_id, starts_at, ends_at, requested_by)
  values (p_night_id, n.starts_at, ends, me)
  returning * into result;
  return result;
end;
$$;

-- Not booked yet: simply cancelled. Booked: the agent cancels it in the booking tool.
create function cancel_court_booking(p_booking_id uuid) returns court_bookings
language plpgsql security definer set search_path = public as $$
declare
  result court_bookings;
begin
  if current_player_id() is null or not current_player_can_book() then
    raise exception 'you can''t cancel court bookings' using errcode = '42501';
  end if;

  update court_bookings
    set status = case when status = 'booked' then 'cancel_requested' else 'cancelled' end,
        message = null,
        updated_at = now()
    where id = p_booking_id and status in ('requested', 'queued', 'booked')
    returning * into result;
  if not found then
    raise exception 'nothing to cancel' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

revoke execute on function request_court_booking(uuid) from public, anon;
revoke execute on function cancel_court_booking(uuid) from public, anon;
grant execute on function request_court_booking(uuid) to authenticated;
grant execute on function cancel_court_booking(uuid) to authenticated;

-- ── Keep nights and bookings consistent ─────────────────────────────────────

-- A booked night can't move: the booked court would stay at the old time.
create function guard_booked_night_time() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at)
     and exists (select 1 from court_bookings
                 where night_id = old.id
                   and status in ('requested', 'queued', 'booked', 'cancel_requested')) then
    raise exception 'cancel the court booking before changing the time' using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger night_time_locked_while_booked
  before update on game_nights
  for each row execute function guard_booked_night_time();

-- Deleting a night releases its court.
create function release_court_on_night_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update court_bookings
    set status = case when status = 'booked' then 'cancel_requested' else 'cancelled' end,
        message = 'night deleted',
        updated_at = now()
    where night_id = old.id and status in ('requested', 'queued', 'booked');
  return old;
end;
$$;

create trigger night_delete_releases_court
  before delete on game_nights
  for each row execute function release_court_on_night_delete();

-- ── When the courts are free ────────────────────────────────────────────────
-- One row, written by the agent: match options per day as the booking script
-- computes them (start, end, which courts are free). No names, ever.

create table court_availability (
  id smallint primary key default 1 check (id = 1),
  updated_at timestamptz not null default now(),
  options jsonb not null default '[]'::jsonb
);

insert into court_availability (id) values (1);

alter table court_availability enable row level security;

create policy "players read court availability" on court_availability
  for select to authenticated
  using (current_player_id() is not null);

revoke all on court_availability from anon, authenticated;
grant select on court_availability to authenticated;
grant select, insert, update on court_availability to service_role;
