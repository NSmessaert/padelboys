-- Push "X WANTS TO JOIN" to the admin the moment a new account lands in the
-- waiting room (see player_approval), so nobody waits on a LET IN that the
-- admin doesn't know about.
--
-- Same shape as notify_night_joined: fired from Postgres, failure-contained so
-- a push outage can never block signing up, and security definer so it can
-- read the two Vault secrets (project_url, service_role_key).

create function notify_player_waiting() returns trigger
language plpgsql security definer set search_path = public, extensions, net, vault as $$
begin
  begin
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify-player-waiting',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
      ),
      body := jsonb_build_object('playerId', new.id)
    );
  exception when others then
    raise warning 'notify_player_waiting: push dispatch failed: %', sqlerrm;
  end;
  return new;
end;
$$;

create trigger player_waiting_notify
  after insert on players
  for each row
  when (not new.approved)
  execute function notify_player_waiting();
