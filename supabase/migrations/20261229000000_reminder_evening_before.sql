-- The reminder at 16:00 came too late for a game that starts earlier in the
-- day, so those now get it at 20:00 the evening before.
--
-- pg_cron schedules in UTC, and Brussels is UTC+1 in winter and UTC+2 in
-- summer, so each of the two moments runs at both possible UTC hours. The
-- function checks the Brussels clock and decides which games are due.

select cron.unschedule('game-day-reminder');

select
  cron.schedule(
    'game-day-reminder',
    '0 14,15,18,19 * * *',
    $$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/game-day-reminder',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
      ),
      body := '{}'::jsonb
    );
    $$
  );
