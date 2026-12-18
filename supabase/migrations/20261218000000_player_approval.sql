-- Joining the group needs the admin's approval.
--
-- Google sign-in is open to every Google account, and create_player() gave
-- every account a player row, so anyone who found the URL could sign up and
-- plan nights. Now a new account lands in a waiting room: it gets its player
-- row (so the username is reserved and the admin can see who it is), but it
-- isn't a player yet until the admin lets it in from the account tab.
--
-- Every policy on the app's tables already goes through current_player_id(),
-- so making that return null for players who aren't approved yet locks a
-- waiting account out of nights, joins, sets, saved avatars and push in one
-- place.

alter table players add column approved boolean not null default false;

-- Everyone who is already in stays in.
update players set approved = true;

-- The first account (the admin, see create_player in the accounts migration)
-- lets itself in. Clients can't insert players directly, only through
-- create_player(), so this is the only way a new row starts out approved.
create function approve_admin_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_admin then
    new.approved := true;
  end if;
  return new;
end;
$$;

create trigger admin_is_approved
  before insert on players
  for each row execute function approve_admin_on_signup();

-- create or replace keeps the existing grants; options are restated because
-- create or replace resets them.
create or replace function current_player_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from players where user_id = auth.uid() and approved
$$;

-- ── Who sees whom ───────────────────────────────────────────────────────────
-- Players see the approved roster. A waiting account sees only its own row
-- (so the app can show the waiting room). The admin also sees who's waiting.

drop policy "signed-in users read the roster" on players;

create policy "players read the roster" on players
  for select to authenticated
  using (
    user_id = auth.uid()
    or (approved and current_player_id() is not null)
    or current_player_is_admin()
  );

-- ── Letting people in ───────────────────────────────────────────────────────

create function approve_player(p_player_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not current_player_is_admin() then
    raise exception 'only the admin can let players in' using errcode = '42501';
  end if;
  update players set approved = true where id = p_player_id;
end;
$$;

-- Declining removes the waiting player row. The Google account itself stays,
-- so the person could ask again; for a group of friends that is fine.
create function decline_player(p_player_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not current_player_is_admin() then
    raise exception 'only the admin can decline players' using errcode = '42501';
  end if;
  delete from players where id = p_player_id and not approved;
end;
$$;

revoke execute on function approve_player(uuid) from public, anon;
revoke execute on function decline_player(uuid) from public, anon;
grant execute on function approve_player(uuid) to authenticated;
grant execute on function decline_player(uuid) to authenticated;
