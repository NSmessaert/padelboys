-- The first booking integration was dropped before it shipped: no sync was
-- ever wired up, no night ever carried a court or an external_item_id, and its
-- edge function is deleted. Nights are planned in the app and nowhere else, so the columns go with it.
--
-- `if exists` because 20260818040000 was only ever applied to the live project
-- and never committed — a database built from this repo alone never had them.

alter table game_nights drop column if exists external_item_id;
alter table game_nights drop column if exists source;
alter table game_nights drop column if exists court;
