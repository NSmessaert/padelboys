-- Scores belong to the players of the game: only they and the admin can log or
-- delete its sets, and finish it. Until now any approved player could.
--
-- Past games the admin adds have no joined players, so those stay admin-only.

create function current_player_can_score_night(p_night_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select current_player_is_admin()
      or exists (
        select 1 from night_players
        where night_id = p_night_id and player_id = current_player_id()
      )
$$;

revoke execute on function current_player_can_score_night(uuid) from public, anon;
grant execute on function current_player_can_score_night(uuid) to authenticated;

drop policy "players log sets" on sets;
drop policy "players delete sets" on sets;

create policy "participants log sets" on sets
  for insert to authenticated
  with check (current_player_can_score_night(night_id));

create policy "participants delete sets" on sets
  for delete to authenticated
  using (current_player_can_score_night(night_id));

-- Row-level policies can't tell columns apart, so finishing needs a guard, like
-- changing the time does. Calls without a signed-in user (service role, SQL
-- editor) are not restricted.
create function guard_night_status_edit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not current_player_can_score_night(old.id) then
    raise exception 'only the players or the admin can finish a night' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger night_status_edit_participants_only
  before update on game_nights
  for each row
  when (new.status is distinct from old.status)
  execute function guard_night_status_edit();
