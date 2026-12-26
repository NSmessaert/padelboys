-- Adding a past game inserts a night that is already finished, and that sent
-- everyone a "NEW NIGHT PLANNED" push too. Only announce upcoming games.
drop trigger game_night_planned_notify on game_nights;

create trigger game_night_planned_notify
  after insert on game_nights
  for each row
  when (new.status = 'upcoming')
  execute function notify_night_planned();
