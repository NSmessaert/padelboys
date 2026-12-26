-- Vote on a time: one question to the group with 2 to 5 possible times.
--
-- Every proposed time is an ordinary game night, linked to the others by
-- vote_id, so joining, the cap of 4 and booking work as they always did. The
-- first time to get a court request wins: at 4 players that happens by itself,
-- or earlier with BOOK NOW. While it has one, the vote's other times are off:
-- the app hides them and nobody can join or book them. Nothing is stored about
-- that, so when the booking fails or is cancelled they are simply back.

alter table game_nights add column vote_id uuid;
create index game_nights_vote on game_nights (vote_id) where vote_id is not null;

-- Has another time of this night's vote won? Mirrors splitVotes() in
-- src/lib/votes.js.
create function vote_won_by_other(p_night_id uuid) returns boolean
language sql volatile security definer set search_path = public as $$
  select exists (
    select 1
    from game_nights me
    join game_nights other on other.vote_id = me.vote_id and other.id <> me.id
    where me.id = p_night_id
      and (other.status = 'finished'
           or other.court_booked
           or exists (select 1 from court_bookings b
                      where b.night_id = other.id
                        and b.status in ('requested', 'queued', 'booked', 'cancel_requested')))
  )
$$;

revoke execute on function vote_won_by_other(uuid) from public, anon, authenticated;

-- ── Joining and booking respect the winner ──────────────────────────────────

create or replace function enforce_night_player_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from game_nights where id = new.night_id for update;
  if (select count(*) from night_players where night_id = new.night_id) >= 4 then
    raise exception 'game night already has 4 players';
  end if;
  if vote_won_by_other(new.night_id) then
    raise exception 'another time of this vote is already on' using errcode = '55000';
  end if;
  return new;
end;
$$;

create or replace function insert_court_booking(p_night_id uuid, p_requested_by uuid, p_auto boolean) returns court_bookings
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

  -- One at a time per vote, so two times that fill up at the same moment
  -- can't both win.
  if n.vote_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(n.vote_id::text, 0));
    if vote_won_by_other(p_night_id) then
      raise exception 'another time of this vote is already on' using errcode = '55000';
    end if;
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

-- ── Starting a vote ─────────────────────────────────────────────────────────

-- Votes only come from propose_times(), so nobody can add a time to somebody
-- else's vote.
drop policy "players plan game nights" on game_nights;

create policy "players plan game nights" on game_nights
  for insert to authenticated
  with check (
    created_by = current_player_id()
    and (status = 'upcoming' or current_player_is_admin())
    and vote_id is null
  );

-- One push for the whole vote, sent by propose_times(), not one per time.
drop trigger game_night_planned_notify on game_nights;

create trigger game_night_planned_notify
  after insert on game_nights
  for each row
  when (new.status = 'upcoming' and new.vote_id is null)
  execute function notify_night_planned();

-- p_times: [{"starts_at": "...", "ends_at": "..."}, ...]. The proposer can make
-- all of them. Returns the new nights.
create function propose_times(p_times jsonb) returns setof game_nights
language plpgsql security definer set search_path = public as $$
declare
  me uuid := current_player_id();
  vote uuid := gen_random_uuid();
  slot record;
  n game_nights;
begin
  if me is null then
    raise exception 'only players can propose times' using errcode = '42501';
  end if;
  if jsonb_typeof(p_times) is distinct from 'array' then
    raise exception 'times must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_times) not between 2 and 5 then
    raise exception 'a vote has 2 to 5 times' using errcode = '22023';
  end if;

  for slot in
    select distinct (t ->> 'starts_at')::timestamptz as starts_at, (t ->> 'ends_at')::timestamptz as ends_at
    from jsonb_array_elements(p_times) t
    order by 1, 2
  loop
    if slot.starts_at is null or slot.ends_at is null or slot.starts_at <= now()
       or slot.ends_at <= slot.starts_at or slot.ends_at - slot.starts_at > interval '120 minutes' then
      raise exception 'every time needs a start in the future and an end at most 2 hours later' using errcode = '22023';
    end if;
    insert into game_nights (starts_at, ends_at, created_by, vote_id)
    values (slot.starts_at, slot.ends_at, me, vote)
    returning * into n;
    insert into night_players (night_id, player_id) values (n.id, me);
    return next n;
  end loop;

  if (select count(*) from game_nights where vote_id = vote) < 2 then
    raise exception 'a vote needs at least 2 different times' using errcode = '22023';
  end if;

  -- A push outage must never block planning, as in notify_night_planned().
  begin
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify-night-planned',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
      ),
      body := jsonb_build_object('voteId', vote, 'plannerId', me)
    );
  exception when others then
    raise warning 'propose_times: push dispatch failed: %', sqlerrm;
  end;
end;
$$;

revoke execute on function propose_times(jsonb) from public, anon;
grant execute on function propose_times(jsonb) to authenticated;
