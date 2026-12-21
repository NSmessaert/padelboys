-- Two notices for planned games.
--
-- 1. Time changed. When a game's time changes while other players have
--    joined, the game remembers the time they signed up for (moved_from_*),
--    so the card can show "WAS 19:00-21:00", and the joined players get a
--    push (notify-night-moved). Moving it back to that time clears the note.
--
-- 2. Slot taken. booking-agent checks planned games against the courts-free
--    snapshot on every availability report, and pushes once when no court is
--    free for a game's whole slot any more. slot_taken_notified makes it say
--    that only once; it resets when the slot frees up or the time changes.

alter table game_nights
  add column moved_from_start timestamptz,
  add column moved_from_end timestamptz,
  add column slot_taken_notified boolean not null default false;

-- These three columns are the server's: an app update can't set them, only
-- this trigger (on a time change) and the service role (booking-agent).
create function note_night_time_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mover uuid := current_player_id();
begin
  if auth.uid() is not null then
    new.moved_from_start := old.moved_from_start;
    new.moved_from_end := old.moved_from_end;
    new.slot_taken_notified := old.slot_taken_notified;
  end if;

  if new.starts_at is not distinct from old.starts_at and new.ends_at is not distinct from old.ends_at then
    return new;
  end if;

  new.slot_taken_notified := false;

  if new.moved_from_start is null then
    if exists (select 1 from night_players where night_id = new.id and player_id is distinct from mover) then
      new.moved_from_start := old.starts_at;
      new.moved_from_end := old.ends_at;
    end if;
  elsif new.starts_at = new.moved_from_start and new.ends_at is not distinct from new.moved_from_end then
    new.moved_from_start := null;
    new.moved_from_end := null;
  end if;
  return new;
end;
$$;

create trigger night_time_change_note
  before update on game_nights
  for each row execute function note_night_time_change();

-- Push the change to everyone who joined, except whoever made it. Failure
-- contained like the other notification triggers: a push outage must never
-- block editing a game.
create function notify_night_moved() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mover uuid := current_player_id();
begin
  if not exists (select 1 from night_players where night_id = new.id and player_id is distinct from mover) then
    return new;
  end if;
  begin
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify-night-moved',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
      ),
      body := jsonb_build_object(
        'nightId', new.id,
        'moverId', mover,
        'oldStart', old.starts_at,
        'oldEnd', old.ends_at
      )
    );
  exception when others then
    raise warning 'notify_night_moved: push dispatch failed: %', sqlerrm;
  end;
  return new;
end;
$$;

create trigger night_time_change_push
  after update of starts_at, ends_at on game_nights
  for each row
  when (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at)
  execute function notify_night_moved();
