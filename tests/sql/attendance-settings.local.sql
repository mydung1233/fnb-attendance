-- Disposable database only, with an Admin and a non-Admin profile.
begin;
do $$
declare
  today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  boundary timestamptz := (today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  admin_id uuid;
  other_id uuid;
  result jsonb;
  bad integer[];
  internal regprocedure := 'private.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)'::regprocedure;
  writer regprocedure := 'public.attendance_settings_save(date,integer,integer,integer,integer,integer)'::regprocedure;
  reader regprocedure := 'public.attendance_settings_read(boolean)'::regprocedure;
begin
  if exists(select from pg_proc p join pg_roles r on r.oid=p.proowner
    where p.oid in (internal,writer,reader) and (not p.prosecdef or r.rolname in ('authenticated','anon','service_role','authenticator')
    or not coalesce(p.proconfig @> array['search_path=pg_catalog'],false)))
    or exists(select from pg_roles r where r.rolname in ('anon','authenticated','service_role','authenticator')
      and (has_function_privilege(r.oid,internal,'EXECUTE')
        or has_function_privilege(r.oid,writer,'EXECUTE') <> (r.rolname='authenticated')
        or has_function_privilege(r.oid,reader,'EXECUTE') <> (r.rolname='authenticated')
        or has_table_privilege(r.oid,'private.attendance_limits','INSERT,UPDATE,DELETE'))) then
    raise exception 'Unexpected ownership or ACL';
  end if;
  select id into strict admin_id from public.profiles where role='ADMIN' limit 1;
  select id into strict other_id from public.profiles where role<>'ADMIN' limit 1;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',other_id::text,true);
  begin
    perform public.attendance_settings_save(today+1,0,0,0,0,0);
    raise exception 'Non-admin saved settings';
  exception when insufficient_privilege then null; end;
  begin
    perform public.attendance_settings_read(true);
    raise exception 'Non-admin read history';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  foreach bad slice 1 in array array[
    [241,0,0,0,0],[0,61,61,0,0],[0,0,241,0,0],[0,0,0,721,0],[0,0,0,0,61],
    [null,0,0,0,0],[0,null,0,0,0],[0,0,null,0,0],[0,0,0,null,0],[0,0,0,0,null]
  ] loop
    begin
      perform public.attendance_settings_save(today+1,bad[1],bad[2],bad[3],bad[4],bad[5]);
      raise exception 'Invalid settings accepted';
    exception when check_violation or not_null_violation then null; end;
  end loop;
  begin
    perform public.attendance_settings_save(today,0,0,0,0,0);
    raise exception 'Retroactive policy accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.attendance_settings_save(today+1,0,6,5,0,0);
    raise exception 'Excess grace accepted';
  exception when check_violation then null; end;
  begin
    perform public.attendance_settings_save(today+1,0,0,0,0,-1);
    raise exception 'Negative grace accepted';
  exception when check_violation then null; end;
  perform public.attendance_settings_save(today+1,0,0,0,0,0);
  perform public.attendance_settings_save(today+1,30,10,10,90,3);
  result := public.attendance_settings_read(true);
  reset role;
  if jsonb_array_length(result->'rows') <> 3
    or (select checkout_minutes from private.attendance_limits_at(boundary-interval '1 microsecond')) <> 120
    or (select early_out_minutes from private.attendance_limits_at(boundary)) <> 3
    or jsonb_array_length(public.attendance_settings_read(false)->'rows') <> 1 then
    raise exception 'Revision boundary/history mismatch';
  end if;
  if (select checkout_minutes from private.attendance_limits_at(boundary,1)) <> 120 then
    raise exception 'Overnight session lost its version';
  end if;
  begin
    update private.attendance_limits set checkout_minutes=1 where revision=1;
    raise exception 'Mutable policy';
  exception when check_violation then null; end;
end $$;
rollback;
