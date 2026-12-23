begin;

-- Retain EXTEND for existing clients. The old deadline no longer sets a lower bound.
create or replace function public.sheet_dispatch(p_branch uuid,p_month date,p_action text,p_deadline timestamptz default null,p_note text default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare r private.sheet_reviews; person uuid; ts timestamptz;
begin
  perform pg_advisory_xact_lock(84373,6);
  ts:=clock_timestamp();
  if public.phase3_is_admin() is not true then raise exception 'Chỉ Admin được gửi đối chiếu.' using errcode='42501'; end if;
  if p_branch is null or p_month is null or not isfinite(p_month) or extract(day from p_month)<>1
    or p_month>(ts at time zone 'Asia/Ho_Chi_Minh')::date or length(p_note)>500 then raise exception 'Kỳ công hoặc ghi chú không hợp lệ.'; end if;
  perform private.timesheet_assert_open(p_branch,p_month);
  select * into r from private.sheet_reviews where branch_id=p_branch and month=p_month for update;
  if p_action='SEND' then
    if r.id is not null then raise exception 'Đã gửi đối chiếu.'; end if;
    if exists(select from private.timesheet_issues(p_branch,p_month)) or exists(
      select from public.work_schedules w join public.attendance_sessions a on a.schedule_id=w.id
      where w.branch_id=p_branch and w.work_date>=p_month and w.work_date<p_month+interval '1 month' and a.state='OPEN')
      then raise exception 'Hãy xử lý các ca và yêu cầu tồn đọng trước khi gửi.'; end if;
    insert into private.sheet_reviews(branch_id,month,deadline,note)
      values(p_branch,p_month,coalesce(p_deadline,clock_timestamp()+interval '48 hours'),nullif(btrim(p_note),'')) returning * into r;
    if r.deadline<=clock_timestamp() then raise exception 'Hạn phản hồi phải ở tương lai.'; end if;
    perform private.sheet_sync(r.id);
  elsif r.id is null then raise exception 'Chưa gửi đối chiếu.';
  elsif p_action in ('EXTEND','REMIND') then
    perform private.sheet_sync(r.id);
    if p_action='EXTEND' then
      if p_deadline is null or not isfinite(p_deadline) or p_deadline<=clock_timestamp() then
        raise exception 'Thời hạn mới phải sau thời gian hiện tại của máy chủ.' using errcode='22023';
      end if;
      if p_deadline=r.deadline then return; end if;
      update private.sheet_reviews set deadline=p_deadline where id=r.id returning * into r;
      update private.sheet_members set needs_extension=false where review_id=r.id and needs_extension;
    else
      if r.deadline<=ts then raise exception 'Hãy chỉnh thời hạn trước khi nhắc.'; end if;
      if r.reminded_at>ts-interval '1 minute' then raise exception 'Vừa gửi nhắc nhở. Vui lòng chờ một phút.'; end if;
      update private.sheet_reviews set reminded_at=ts where id=r.id;
    end if;
    for person in select m.employee_id from private.sheet_members m where m.review_id=r.id and m.confirmed_at is null
      and (p_action='EXTEND' or not exists(select from private.sheet_feedback f where f.review_id=r.id and f.employee_id=m.employee_id and f.decision is null))
    loop perform private.sheet_notice(r,person,case when p_action='EXTEND' then 'Đã điều chỉnh thời hạn đối chiếu' else 'Nhắc xác nhận bảng công' end,
      to_char(r.deadline at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')); end loop;
  else raise exception 'Thao tác không hợp lệ.'; end if;
  insert into private.sheet_events(review_id,action,details) values(r.id,p_action,to_jsonb(r));
end $$;

commit;
