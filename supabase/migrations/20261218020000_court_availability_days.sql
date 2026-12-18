-- Free courts per half hour, for the strip in the plan form.
--
-- The agent's snapshot now also carries, per day, the number of free courts
-- (0, 1 or 2) for every half hour the group plays in:
--   { "date": "2026-12-28", "start": "17:30", "free": [1, 2, 2, 0, ...] }
-- A day that is in the snapshot with only zeroes is fully booked. Still no
-- names, ever.

alter table court_availability add column days jsonb not null default '[]'::jsonb;
