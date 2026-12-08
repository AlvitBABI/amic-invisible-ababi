-- Run the expired-phone purge once a day (00:17 UTC) instead of hourly.
-- event_date < current_date means phones are removed in the first run after
-- the event day ends.
select cron.unschedule(jobid) from cron.job where jobname = 'purge-expired-phones';
select cron.schedule('purge-expired-phones', '17 0 * * *', 'select private.purge_expired_phones()');
