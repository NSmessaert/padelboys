-- The usual courts are roughly €20/hour cheaper than any other club, so where a
-- night was booked on is the one fact needed to price what the group saved.
-- This is deliberately the smallest possible version of a location field: a
-- boolean, no club list, no booking integration (see the note in docs/spec.md).
--
-- Default true because that is where the boys book unless someone says
-- otherwise, so the plan form ships with the lever already on.

alter table game_nights add column at_home_club boolean not null default true;

-- Every night played so far was there except 18/08, which was elsewhere.
update game_nights
  set at_home_club = false
  where starts_at >= timestamptz '2026-08-18 00:00:00+00'
    and starts_at < timestamptz '2026-08-19 00:00:00+00';
