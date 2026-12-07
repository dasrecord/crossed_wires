create extension if not exists pg_cron;
select cron.schedule('crossed-wires-clocks', '1 second', 'select public.expire_room_clocks()');
select cron.schedule('crossed-wires-cleanup', '0 4 * * *', $$delete from public.room_states where updated_at < now() - interval '2 days'$$);