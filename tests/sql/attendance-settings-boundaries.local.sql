-- Disposable migrated database only. Exercise the installed submit body with a deterministic clock.
begin;
do $$
declare
  body text := pg_get_functiondef('private.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)'::regprocedure);
begin
  if position('private.attendance_submit(' in body)=0 or position('now_at := clock_timestamp();' in body)=0 then
    raise exception 'Unexpected submit definition';
  end if;
  execute replace(replace(body,'private.attendance_submit(', 'pg_temp.submit_at('),
    'now_at := clock_timestamp();', 'now_at := current_setting(''test.instant'')::timestamptz;');
end $$;

create function pg_temp.punch(worker uuid, shift_id uuid, action text, instant timestamptz)
returns void language plpgsql as $$
declare
  attempt uuid := gen_random_uuid();
  nonce bytea := sha256(convert_to(attempt::text,'UTF8'));
  result jsonb;
  challenge uuid;
  until_at timestamptz := instant + interval '10 seconds';
begin
  perform set_config('test.instant',instant::text,true);
  result := pg_temp.submit_at(worker,attempt,shift_id,action,sha256(nonce),null);
  if result->>'outcome' is distinct from 'PENDING' then raise exception 'Issue: %',result; end if;
  challenge := (result->>'challenge_id')::uuid;
  insert into private.attendance_provider_transactions values (challenge,'mvp-facenet512-fasnet',challenge::text);
  insert into private.attendance_verification_results(challenge_id,factor,verifier_id,verdict,verified_at,
    valid_until,gps_sample_at,gps_distance_m,gps_accuracy_m,provider_challenge_id) values
    (challenge,'GPS','mvp-gps','PASS',instant,until_at,instant,0,10,null),
    (challenge,'FACE_1_TO_1','mvp-facenet512-fasnet','PASS',instant,until_at,null,null,null,challenge),
    (challenge,'LIVENESS','mvp-facenet512-fasnet','PASS',instant,until_at,null,null,null,challenge);
  result := pg_temp.submit_at(worker,attempt,shift_id,action,null,nonce);
  if result->>'outcome' is distinct from 'ACCEPTED' or
    result is distinct from pg_temp.submit_at(worker,attempt,shift_id,action,null,nonce) then
    raise exception 'Finalize/replay: %',result;
  end if;
end $$;

do $$
declare
  worker uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  shift uuid := gen_random_uuid();
  sid uuid;
  today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  midnight timestamptz := (today+2)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  start_at timestamptz;
  end_at timestamptz;
  expected bigint;
  item record;
begin
  perform set_config('request.jwt.claim.sub',(select id::text from public.profiles where role='ADMIN' limit 1),true);
  perform public.attendance_settings_save(today+2,30,10,45,90,3);
  perform public.attendance_settings_save(today+4,0,0,0,0,0);
  select revision into strict expected from private.attendance_limits_at(midnight);
  insert into auth.users(id,email) values(worker,'limits-worker@example.test');
  insert into public.employees(user_id,employee_code,employment_type,start_date)
    values(worker,'LIMITS-E','FULL_TIME',today-1);
  insert into public.branches(id,branch_code,name,latitude,longitude) values(branch,'LIMITS','Limits',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(worker,branch,today-1);
  insert into public.shifts(id,branch_id,code,name,start_time,end_time) values(shift,branch,'LIMITS','Day','07:00','12:00');
  for item in select * from (values
    (5,-600,60,'ON_TIME','EARLY_OUT',1::bigint,120),
    (420,600,180,'ON_TIME','ON_TIME',expected,90),
    (1860,601,181,'ON_TIME','EARLY_OUT',expected,90),
    (2760,0,180,'ON_TIME','ON_TIME',expected,90)
  ) t(offset_min,late_sec,early_sec,in_flag,out_flag,rev,deadline) loop
    start_at := midnight+make_interval(mins=>item.offset_min);
    end_at := start_at+interval '5 hours';
    insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
      shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
      values(worker,branch,shift,(start_at at time zone 'Asia/Ho_Chi_Minh')::date,start_at,end_at,'LIMITS','Day',0)
      returning id into sid;
    perform pg_temp.punch(worker,sid,'CHECK_IN',start_at+make_interval(secs=>item.late_sec));
    begin
      update public.work_schedules set scheduled_end_at=end_at+interval '1 hour' where id=sid;
      raise exception 'Schedule changed after check-in';
    exception when check_violation then null; end;
    begin
      update public.attendance_sessions set limits_revision=case when item.rev=1 then expected else 1 end
        where schedule_id=sid;
      raise exception 'Revision changed after check-in';
    exception when check_violation then null; end;
    perform pg_temp.punch(worker,sid,'CHECK_OUT',end_at-make_interval(secs=>item.early_sec));
    if not exists(select from public.attendance_sessions where schedule_id=sid and limits_revision=item.rev
      and check_in_timing=item.in_flag and check_out_timing=item.out_flag
      and checkout_deadline_at=end_at+make_interval(mins=>item.deadline)) then
      raise exception 'Mismatch: %',item;
    end if;
  end loop;
end $$;
rollback;
