-- Run after the owner approves hosted deployment, the migration is applied,
-- and the shift-reminder-dispatch function and Vault secrets are configured.
-- Store the project origin as shift_dispatch_project_url and the dedicated
-- function secret as shift_dispatch_secret. Never put their values in this file.
select cron.schedule(
  'shift-reminder-dispatch',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
      where name='shift_dispatch_project_url') || '/functions/v1/shift-reminder-dispatch',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-shift-dispatch-secret',(select decrypted_secret from vault.decrypted_secrets
        where name='shift_dispatch_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);
