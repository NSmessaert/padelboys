-- Booking without waiting for the admin.
--
-- 1. BOOK no longer needs 4 players: whoever has booking rights can book a
--    planned game early, when they expect it to fill up.
-- 2. A game that reaches 4 players requests its court by itself. The same
--    happens when a full game without a booking moves to another time (say,
--    after the first attempt failed because no court was free).
--
-- An automatic request stands for "4 players are in", so it is withdrawn when
-- somebody leaves before the court is actually booked. A court that is booked,
-- and anything requested by hand, stays until somebody cancels it.

alter table court_bookings add column auto boolean not null default false;

-- The checks and the insert, shared by the BOOK button and the triggers.
create function insert_court_booking(p_night_id uuid, p_requested_by uuid, p_auto boolean) returns court_bookings
language plpgsql security definer set search_path = public as $$
declare
  n game_nights;
  ends timestamptz;
  result court_bookings;
begin
  select * into n from game_nights where id = p_night_id for update;
  if not found then
    raise exception 'night not found' using errcode = 'P0002';
  end if;
  if n.status = 'finished' or n.starts_at <= now() then
    raise exception 'that night has already started' using errcode = '22023';
  end if;

  -- Cronos bookings start on the hour or half hour and last at most 120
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

  insert into court_bookings (night_id, starts_at, ends_at, requested_by, auto)
  values (p_night_id, n.starts_at, ends, p_requested_by, p_auto)
  returning * into result;
  return result;
end;
$$;

-- Internal: it doesn't check who is asking.
revoke execute on function insert_court_booking(uuid, uuid, boolean) from public, anon, authenticated;

create or replace function request_court_booking(p_night_id uuid) returns court_bookings
language plpgsql security definer set search_path = public as $$
declare
  me uuid := current_player_id();
begin
  if me is null or not current_player_can_book() then
    raise exception 'you can''t book courts' using errcode = '42501';
  end if;
  return insert_court_booking(p_night_id, me, false);
end;
$$;

-- Requests the court if the game is full and has no booking in progress.
-- Never raises: joining or moving a game must work even if this doesn't.
create function auto_book_night(p_night_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Lock the night first, so two players joining at the same moment can't
  -- both miss the other one in the count.
  perform 1 from game_nights
    where id = p_night_id and status <> 'finished' and starts_at > now()
    for update;
  if not found then return; end if;
  if (select count(*) from night_players where night_id = p_night_id) < 4 then return; end if;
  if exists (select 1 from court_bookings
             where night_id = p_night_id
               and status in ('requested', 'queued', 'booked', 'cancel_requested')) then
    return;
  end if;
  perform insert_court_booking(p_night_id, null, true);
exception when others then
  raise warning 'auto_book_night: %', sqlerrm;
end;
$$;

revoke execute on function auto_book_night(uuid) from public, anon, authenticated;

create function auto_book_on_join() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform auto_book_night(new.night_id);
  return new;
end;
$$;

create trigger night_full_books_court
  after insert on night_players
  for each row execute function auto_book_on_join();

create function auto_book_on_time_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform auto_book_night(new.id);
  return new;
end;
$$;

create trigger night_moved_books_court
  after update of starts_at, ends_at on game_nights
  for each row
  when (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at)
  execute function auto_book_on_time_change();

-- Somebody left before the court was booked: take the automatic request back.
-- If the agent is booking it at this very moment, its report is refused and it
-- undoes the booking at Cronos.
create function withdraw_auto_booking_on_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from night_players where night_id = old.night_id) < 4 then
    update court_bookings
      set status = 'cancelled', message = 'a player left', updated_at = now()
      where night_id = old.night_id and auto and status in ('requested', 'queued');
  end if;
  return old;
end;
$$;

create trigger night_not_full_withdraws_auto_booking
  after delete on night_players
  for each row execute function withdraw_auto_booking_on_leave();
