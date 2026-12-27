-- A vote can have up to 10 possible times instead of 5: the card groups them per
-- day now, so a longer list stays readable. Nothing else in propose_times()
-- changes. Keep the limit the same as MAX_VOTE_TIMES in src/lib/votes.js.
create or replace function propose_times(p_times jsonb) returns setof game_nights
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
  if jsonb_array_length(p_times) not between 2 and 10 then
    raise exception 'a vote has 2 to 10 times' using errcode = '22023';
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
