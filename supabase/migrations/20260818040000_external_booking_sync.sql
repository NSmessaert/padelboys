-- Track game nights created from a court booking in the external booking tool,
-- so they can be upserted idempotently by external_item_id instead of
-- duplicated on every retry of the sync.
alter table game_nights add column court text;
alter table game_nights add column source text not null default 'manual'
  check (source in ('manual', 'external'));
alter table game_nights add column external_item_id integer unique;
