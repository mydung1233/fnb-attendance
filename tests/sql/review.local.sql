begin;
do $$
declare
  boss uuid:=gen_random_uuid(); mgr uuid:=gen_random_uuid(); worker uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); m date:=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date;
  template uuid; schedule uuid; outsider uuid:=gen_random_uuid();
  report jsonb; slip jsonb; rid uuid; fid uuid; rev int; totals jsonb:='{"employees":1,"scheduled":1,"credited":0,"supplemental":0,"overtime":0}';
begin
  insert into auth.users(id,email) values(boss,'boss@test.local'),(mgr,'manager@test.local'),(worker,'worker@test.local');
  update public.profiles set role='ADMIN' where id=boss;
  update public.profiles set role='MANAGER' where id=mgr;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values
    (worker,'NV01','FULL_TIME',m),(mgr,'QL01','FULL_TIME',m);
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (b,'AA','Test A',10,106),(other,'BB','Test B',10,106);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(mgr,b,m),(worker,b,m);
  insert into auth.users(id,email) values(outsider,'outside@test.local');
  update public.profiles set role='MANAGER' where id=outsider;
  insert into public.employees(user_id,employee_code,employment_type,start_date) values(outsider,'QL02','FULL_TIME',m);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values(outsider,other,m);
  insert into storage.objects(bucket_id,name) values('request-attachments',worker::text||'/proof');
  perform set_config('request.jwt.claim.sub',boss::text,true);

  insert into public.shifts(branch_id,code,name,start_time,end_time) values(b,'AM','Morning','00:00','00:01') returning id into template;
  insert into public.work_schedules(employee_id,branch_id,shift_id,work_date,scheduled_start_at,scheduled_end_at,
    shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
    values(worker,b,template,m,m::timestamp at time zone 'Asia/Ho_Chi_Minh',
    (m+time '00:01') at time zone 'Asia/Ho_Chi_Minh','AM','Morning',0) returning id into schedule;

  begin perform public.sheet_dispatch(b,m,'SEND'); raise exception 'missing'; exception when raise_exception then
    if sqlerrm='missing' then raise; end if; end;
  select jsonb_build_array(jsonb_build_object('id',schedule,'token',s.token)) into strict report from public.timesheet_zero_status(array[schedule]) s where eligible;
  perform public.timesheet_absence_set(report,false,'test');
  begin perform public.timesheet_close_early(b,m,0,'test',totals); raise exception 'bypass'; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  begin perform public.sheet_dispatch(b,m,'SEND'); raise exception 'manager'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.sheet_dispatch(b,m,'SEND');
  select id into strict rid from private.sheet_reviews where branch_id=b;
  begin perform public.sheet_dispatch(b,m,'SEND'); raise exception 'duplicate'; exception when raise_exception then
    if sqlerrm='duplicate' then raise; end if; end;
  if (select count(*) from public.sheet_notices where recipient=worker)<>1 then raise exception 'notice'; end if;
  begin perform public.sheet_dispatch(b,m,'EXTEND',clock_timestamp()); raise exception 'past deadline';
  exception when invalid_parameter_value then null; end;
  begin perform public.timesheet_close_early(b,m,0,'test',totals); raise exception 'unconfirmed'; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  begin perform public.sheet_reply(rid,1); raise exception 'foreign'; exception when insufficient_privilege then null; end;
  begin perform public.sheet_dispatch(b,m,'EXTEND',clock_timestamp()+interval '1 minute'); raise exception 'manager deadline';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  if jsonb_array_length(public.sheet_read()->'reviews')<>1 then raise exception 'visibility'; end if;
  slip:=jsonb_build_object('kind','MISSING','date',m,'body','Missing shift');
  perform public.sheet_reply(rid,1,slip||jsonb_build_object('attachment',worker::text||'/proof'));
  begin perform public.sheet_reply(rid,1,slip); raise exception 'duplicate'; exception when unique_violation then null; end;
  select id into strict fid from private.sheet_feedback where review_id=rid;
  begin perform public.sheet_decide(fid,'REJECTED','test'); raise exception 'self'; exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.sheet_inbox(fid)<>'[]'::jsonb or exists(select from storage.objects where name=worker::text||'/proof')
    or exists(select from public.sheet_notices where feedback_id=fid) then raise exception 'cross branch'; end if;
  begin perform public.sheet_decide(fid,'REJECTED','test'); raise exception 'outside'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  if not exists(select from storage.objects where name=worker::text||'/proof')
    or not exists(select from public.sheet_notices where feedback_id=fid) then raise exception 'manager evidence'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  update private.sheet_reviews set deadline=now()-interval '1 minute' where id=rid;
  perform private.sheet_expire_due();
  perform public.sheet_read(b,m,true);
  if exists(select from private.sheet_members where confirmed_at is not null) then raise exception 'pending auto'; end if;
  begin perform public.timesheet_close_early(b,m,0,'test',totals); raise exception 'pending'; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  if jsonb_array_length(public.sheet_inbox())<>1 then raise exception 'inbox'; end if;
  begin perform public.sheet_decide(fid,'REJECTED',' '); raise exception 'blank'; exception when invalid_parameter_value then null; end;
  perform public.sheet_decide(fid,'REJECTED','Không có ca');
  perform set_config('request.jwt.claim.sub',worker::text,true);
  begin perform public.sheet_reply(rid,1,slip); raise exception 'expired'; exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.timesheet_close_early(b,m,0,'test',totals);
  begin perform public.sheet_dispatch(b,m,'EXTEND',clock_timestamp()+interval '2 minutes'); raise exception 'closed deadline';
  exception when sqlstate '55000' then null; end;
  perform public.sheet_read(b,m,true);
  perform private.sheet_expire_due();
  if not exists(select from private.sheet_members where review_id=rid and confirmation_source='SYSTEM'
      and confirmed_revision=1 and confirmed_at is not null)
    or (select count(*) from private.sheet_events where action='AUTO_CONFIRM' and actor is null)<>1
    or (select count(*) from public.sheet_notices where title='Hệ thống tự xác nhận bảng công')<>1
    then raise exception 'close fallback'; end if;
  perform public.timesheet_set_closed(b,m,false,1,'test',null);
  select jsonb_build_array(jsonb_build_object('id',schedule,'token',s.token)) into strict report from public.timesheet_zero_status(array[schedule]) s where can_cancel;
  perform public.timesheet_absence_set(report,true,null);
  set constraints all immediate;
  select jsonb_build_array(jsonb_build_object('id',schedule,'token',s.token)) into strict report from public.timesheet_zero_status(array[schedule]) s where eligible;
  perform public.timesheet_absence_set(report,false,'updated');
  perform private.sheet_expire_due();
  if not exists(select from private.sheet_members where review_id=rid and needs_extension
    and confirmed_at is null and confirmation_source is null and confirmed_revision is null)
    then raise exception 'stale confirmation'; end if;
  begin perform public.timesheet_close_early(b,m,1,'test',totals); raise exception 'extension'; exception when invalid_parameter_value then null; end;
  perform public.sheet_dispatch(b,m,'EXTEND',now()+interval '2 days');
  perform public.sheet_dispatch(b,m,'REMIND');
  select revision into strict rev from private.sheet_members where review_id=rid;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  begin perform public.sheet_reply(rid,1); raise exception 'stale'; exception when serialization_failure then null; end;
  perform public.sheet_reply(rid,rev);
  begin perform public.sheet_reply(rid,rev); raise exception 'duplicate'; exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',boss::text,true);
  perform public.timesheet_close_early(b,m,1,'test',totals);
  perform public.timesheet_set_closed(b,m,false,2,'test',null);
  perform public.attendance_correction_apply(gen_random_uuid(),mgr,b,m,null,'UNASSIGNED',
    (m+time '00:02') at time zone 'Asia/Ho_Chi_Minh',(m+time '00:03') at time zone 'Asia/Ho_Chi_Minh','new',null,null);
  if not exists(select from private.sheet_members where review_id=rid and employee_id=worker and confirmed_at is not null)
    or not exists(select from private.sheet_members where review_id=rid and employee_id=mgr and revision=1)
    then raise exception 'isolated member update'; end if;
  perform set_config('request.jwt.claim.sub',mgr::text,true);
  perform public.sheet_reply(rid,1,slip);
  select id into strict fid from private.sheet_feedback where employee_id=mgr;
  begin perform public.sheet_decide(fid,'REJECTED','test'); raise exception 'manager self'; exception when insufficient_privilege then null; end;
  report:=jsonb_build_object('p_employee',mgr,'p_branch',b,'p_date',m,'p_id',gen_random_uuid(),'p_type','UNASSIGNED',
    'p_in',(m+time '00:04') at time zone 'Asia/Ho_Chi_Minh','p_out',(m+time '00:05') at time zone 'Asia/Ho_Chi_Minh','p_reason','added');
  perform set_config('request.jwt.claim.sub',boss::text,true);
  begin perform public.sheet_decide(fid,'APPLIED',null,report-'p_out'); raise exception 'bad correction'; exception when invalid_parameter_value then null; end;
  if exists(select from private.sheet_feedback where id=fid and decision is not null) then raise exception 'premature decision'; end if;
  perform public.sheet_decide(fid,'APPLIED',null,report);
  if not exists(select from private.sheet_feedback where id=fid and decision='APPLIED' and correction_id=(report->>'p_id')::uuid)
    or not exists(select from private.sheet_members where employee_id=mgr and revision=2 and confirmed_at is null)
    then raise exception 'missing revision'; end if;
  perform public.sheet_dispatch(b,m,'EXTEND',now()+interval '1 minute');
  perform public.sheet_dispatch(b,m,'EXTEND',now()+interval '1 minute');
  if not exists(select from private.sheet_reviews where id=rid and deadline=now()+interval '1 minute')
    or (select count(*) from public.sheet_notices where recipient=mgr and title='Đã điều chỉnh thời hạn đối chiếu'
      and body like '%'||to_char((now()+interval '1 minute') at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'))<>1
    or (select count(*) from public.sheet_notices where recipient=worker and title='Đã điều chỉnh thời hạn đối chiếu')<>1
    then raise exception 'shortening or recipients'; end if;
  perform public.sheet_dispatch(b,m,'EXTEND',now()+interval '2 minutes');
  if not exists(select from private.sheet_reviews where id=rid and deadline=now()+interval '2 minutes')
    then raise exception 'lengthening'; end if;
  update private.sheet_reviews set deadline=now()-interval '1 minute' where id=rid;
  begin
    perform public.sheet_dispatch(b,m,'EXTEND',now()+interval '1 day');
    if not exists(select from private.sheet_members where employee_id=mgr and confirmation_source='SYSTEM')
      then raise exception 'missed old deadline'; end if;
    raise exception 'rollback extension' using errcode='P1234';
  exception when sqlstate 'P1234' then null; end;
  begin
    perform set_config('request.jwt.claim.sub','',true);
    perform private.sheet_expire_due();
    if not exists(select from private.sheet_members where employee_id=mgr and confirmation_source='SYSTEM'
      and confirmed_revision=2) then raise exception 'cron'; end if;
    raise exception 'rollback cron to exercise read' using errcode='P1234';
  exception when sqlstate 'P1234' then null; end;
  perform public.sheet_read(b,m,true);
  perform private.sheet_expire_due();
  if not exists(select from private.sheet_members where employee_id=mgr and confirmation_source='SYSTEM')
    or not exists(select from private.sheet_members where employee_id=worker and confirmation_source='EMPLOYEE')
    or exists(select from public.timesheet_periods where branch_id=b and closed)
    or (select count(*) from public.sheet_notices where title='Hệ thống tự xác nhận bảng công')<>2
    then raise exception 'read fallback'; end if;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  if exists(select from public.sheet_notices where recipient<>worker)
    or jsonb_array_length(public.sheet_read(b,m,true)->'reviews')<>0 or public.sheet_inbox()<>'[]'::jsonb then
    raise exception 'RLS'; end if;
  begin perform 1 from private.sheet_members; raise exception 'private read'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
