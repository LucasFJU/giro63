create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function giro63.recover_editorial_collection()
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
  started_at timestamptz := clock_timestamp();
  local_time timestamp := started_at at time zone 'America/Sao_Paulo';
  today text := local_time::date::text;
  token text;
  expires bigint := floor(extract(epoch from started_at) * 1000)::bigint;
  heartbeat_after text := to_char((started_at - interval '7 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if local_time::time < time '06:05'
    or (select value from giro63.settings where key='automation_paused') is distinct from '0'
    or (select value from giro63.settings where key='automation_publish') is distinct from '1'
    or exists (select 1 from giro63.automation_daily where day=today and (published>=10 or calls>=20))
    or exists (select 1 from giro63.automation_lock where id='runner' and expires_at>expires)
    or exists (
      select 1 from giro63.automation_events
      where created_at>=heartbeat_after and message='GitHub Actions iniciou a coleta.'
    )
  then
    return;
  end if;

  delete from giro63.automation_lock where owner='supabase-cron' and id like 'supabase:%' and expires_at<=expires;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into giro63.automation_lock(id,owner,expires_at)
    values ('supabase:' || encode(sha256(convert_to(token,'UTF8')), 'hex'), 'supabase-cron', expires+120000);

  perform net.http_post(
    url := 'https://giro63.vercel.app/internal/automation/run?recovery=1',
    headers := jsonb_build_object('Authorization','Bearer ' || token,'Content-Type','application/json'),
    timeout_milliseconds := 65000
  );
end
$$;

revoke all on function giro63.recover_editorial_collection() from public, anon, authenticated;
select cron.schedule('giro63-editorial-recovery','*/5 * * * *', 'select giro63.recover_editorial_collection();');
