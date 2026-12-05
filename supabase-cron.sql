-- Add nexora_app_url and nexora_cron_secret using Supabase Vault first.
-- Run from the SQL Editor after deploying and checking /api/healthz.
begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (
    select 1 from vault.decrypted_secrets
    where name = 'nexora_app_url'
      and decrypted_secret ~ '^https://[A-Za-z0-9.-]+$'
  ) then
    raise exception 'Add nexora_app_url in Vault as an HTTPS origin without a trailing slash.';
  end if;

  if not exists (
    select 1 from vault.decrypted_secrets
    where name = 'nexora_cron_secret'
      and length(decrypted_secret) >= 32
  ) then
    raise exception 'Add nexora_cron_secret in Vault with the same value as Vercel CRON_SECRET.';
  end if;
end
$$;

select cron.schedule(
  job_name,
  schedule,
  format($job$
    select net.http_get(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'nexora_app_url') || %L,
      headers := jsonb_build_object(
        'Authorization',
        'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'nexora_cron_secret')
      ),
      timeout_milliseconds := 30000
    );
  $job$, path)
)
from (values
  ('nexora-calendar', '* * * * *', '/api/internal/cron/calendar'),
  ('nexora-maintenance', '*/15 * * * *', '/api/internal/cron/maintenance')
) as jobs(job_name, schedule, path);

commit;
