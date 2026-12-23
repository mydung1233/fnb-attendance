begin;

-- Legacy confirmations could only be made by the employee. Keep closed
-- history, events and snapshots untouched.
alter table private.sheet_members
  add column confirmation_source text check (confirmation_source in ('EMPLOYEE','SYSTEM')),
  add column confirmed_revision integer;
update private.sheet_members set confirmation_source='EMPLOYEE',confirmed_revision=revision
  where confirmed_at is not null;
alter table private.sheet_members add constraint sheet_confirmation_consistent check (
  (confirmed_at is null and confirmation_source is null and confirmed_revision is null)
  or (confirmed_at is not null and confirmation_source is not null and confirmed_revision is not null
    and confirmed_revision=revision and not needs_extension)
);

-- sheet_reply already checks identity, feedback, deadline and the expected
-- revision. sheet_sync clears the timestamp on every changed snapshot.
create function private.sheet_confirmation_fields() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  if new.revision<>old.revision or new.confirmed_at is null then
    new.confirmed_at:=null;
    new.confirmation_source:=null;
    new.confirmed_revision:=null;
  elsif old.confirmed_at is null then
    if new.confirmation_source is null then
      if new.employee_id is distinct from auth.uid() then
        raise exception 'Không thể xác nhận thay nhân viên.' using errcode='42501';
      end if;
      new.confirmation_source:='EMPLOYEE';
    end if;
    new.confirmed_revision:=new.revision;
  end if;
  return new;
end $$;
create trigger sheet_confirmation_fields before update of revision,confirmed_at on private.sheet_members
  for each row execute function private.sheet_confirmation_fields();

-- All callers hold the same exclusive lock as sheet_reply and closing.
-- Only the closing trigger can process a period already marked closed in
-- its own transaction, after synchronizing the final inputs.
create function private.sheet_expire(rid uuid, closing boolean) returns void
language plpgsql set search_path=pg_catalog as $$
declare r private.sheet_reviews; member private.sheet_members;
begin
  select * into strict r from private.sheet_reviews where id=rid for update;
  if r.dirty or r.deadline>clock_timestamp() or (not closing and exists(
      select from public.timesheet_periods p where p.branch_id=r.branch_id and p.month=r.month and p.closed))
    then return; end if;
  for member in
    update private.sheet_members m set confirmed_at=clock_timestamp(),confirmation_source='SYSTEM'
    where m.review_id=r.id and m.confirmed_at is null and not m.needs_extension
      and not exists(select from private.sheet_feedback f where f.review_id=r.id
        and f.employee_id=m.employee_id and f.decision is null)
    returning m.*
  loop
    insert into private.sheet_events(review_id,employee_id,actor,at,action,details)
      values(r.id,member.employee_id,null,member.confirmed_at,'AUTO_CONFIRM',
        to_jsonb(member)||jsonb_build_object('deadline',r.deadline));
    perform private.sheet_notice(r,member.employee_id,'Hệ thống tự xác nhận bảng công',
      'Đã hết hạn phản hồi. Đây không phải là sự đồng ý của nhân viên.');
  end loop;
end $$;

-- sheet_dispatch synchronizes the inputs before extending. Settle the old
-- deadline first, even if the next cron tick has not run yet.
create function private.sheet_before_extension() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  perform private.sheet_expire(old.id,false);
  return new;
end $$;
create trigger sheet_before_extension before update of deadline on private.sheet_reviews
  for each row when (new.deadline>old.deadline and old.deadline<=clock_timestamp())
  execute function private.sheet_before_extension();

create function private.sheet_expire_due() returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare rid uuid;
begin
  -- Do not queue a cron worker behind a bulk update. Retry next minute.
  if not pg_try_advisory_xact_lock(84373,6) then return; end if;
  for rid in select r.id from private.sheet_reviews r
    where r.deadline<=clock_timestamp()
      and not exists(select from public.timesheet_periods p where p.branch_id=r.branch_id and p.month=r.month and p.closed)
      and (r.dirty or exists(select from private.sheet_members m where m.review_id=r.id and m.confirmed_at is null and not m.needs_extension))
    order by r.id
  loop
    if exists(select from private.sheet_reviews where id=rid and dirty) then
      begin
        perform private.sheet_sync(rid);
      exception when insufficient_privilege then
        -- Some credit calculations require an authenticated settings reader.
        -- Leave the period dirty for the next authorized read or close.
        continue;
      end;
    end if;
    perform private.sheet_expire(rid,false);
  end loop;
end $$;

create or replace function private.sheet_gate() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare r private.sheet_reviews; person uuid;
begin
  select * into r from private.sheet_reviews where branch_id=new.branch_id and month=new.month for update;
  if new.action='CLOSE' then
    if r.id is null then raise exception 'Cần gửi đối chiếu trước khi chốt.' using errcode='22023'; end if;
    perform private.sheet_sync(r.id);
    if exists(select from private.sheet_feedback where review_id=r.id and decision is null) then
      raise exception 'Còn phản hồi bảng công chưa xử lý.' using errcode='22023';
    end if;
    if exists(select from private.sheet_members where review_id=r.id and needs_extension) then
      raise exception 'Công thay đổi sau hạn. Hãy gia hạn đối chiếu.' using errcode='22023';
    end if;
    perform private.sheet_expire(r.id,true);
    if exists(select from private.sheet_members where review_id=r.id and confirmed_at is null) then
      raise exception 'Còn nhân viên chưa xác nhận và chưa hết hạn.' using errcode='22023';
    end if;
    for person in select employee_id from private.sheet_members where review_id=r.id loop
      perform private.sheet_notice(r,person,'Bảng công đã chốt');
    end loop;
  end if;
  if r.id is not null then
    insert into private.sheet_events(review_id,action,details) values(r.id,new.action,jsonb_build_object('version',new.version,
      'members',(select jsonb_agg(jsonb_build_array(employee_id,revision,confirmed_at,confirmation_source)) from private.sheet_members where review_id=r.id)));
  end if;
  return new;
end $$;

create or replace function public.sheet_read(p_branch uuid default null,p_month date default null,p_manage boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare rid uuid;
begin
  for rid in select r.id from private.sheet_reviews r where (r.dirty or (r.deadline<=clock_timestamp() and exists (
      select from private.sheet_members u where u.review_id=r.id and u.confirmed_at is null and not u.needs_extension)))
    and not exists(select from public.timesheet_periods t where t.branch_id=r.branch_id and t.month=r.month and t.closed)
    and (p_branch is null or r.branch_id=p_branch) and (p_month is null or r.month=p_month)
    and (public.phase3_can_manage_branch(r.branch_id) or exists(
      select from private.sheet_members m where m.review_id=r.id and m.employee_id=auth.uid())) order by r.id
  loop
    perform pg_advisory_xact_lock(84373,6);
    if not exists(select from private.sheet_reviews r join public.timesheet_periods p using(branch_id,month)
      where r.id=rid and p.closed) then
      if exists(select from private.sheet_reviews where id=rid and dirty) then perform private.sheet_sync(rid); end if;
      perform private.sheet_expire(rid,false);
    end if;
  end loop;
  return (select jsonb_build_object('now',clock_timestamp(),'reviews',coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'branch',r.branch_id,'name',b.name,'month',r.month,'note',r.note,'deadline',r.deadline,
    'closed',coalesce(p.closed,false),'members',coalesce((
      select jsonb_agg(jsonb_build_object('employee',m.employee_id,'revision',m.revision,'confirmed',m.confirmed_at,
        'source',m.confirmation_source,'confirmedRevision',m.confirmed_revision,
        'extend',m.needs_extension,'pending',exists(select from private.sheet_feedback f where f.review_id=r.id
           and f.employee_id=m.employee_id and f.decision is null)))
      from private.sheet_members m where m.review_id=r.id and (p_manage or m.employee_id=auth.uid())
    ),'[]')) order by r.month desc,r.deadline desc),'[]'))
  from private.sheet_reviews r join public.branches b on b.id=r.branch_id
  left join public.timesheet_periods p on p.branch_id=r.branch_id and p.month=r.month
  where (p_branch is null or r.branch_id=p_branch) and (p_month is null or r.month=p_month)
    and (case when p_manage then public.phase3_can_manage_branch(r.branch_id)
      else exists(select from private.sheet_members m where m.review_id=r.id and m.employee_id=auth.uid()) end));
end $$;

revoke all on function private.sheet_confirmation_fields(),private.sheet_expire(uuid,boolean),
  private.sheet_before_extension(),private.sheet_expire_due() from public,anon,authenticated,service_role;

-- Hosted installations can enable pg_cron. Offline and restricted databases
-- still enforce exactly the same rule on read and close.
do $$
begin
  if not exists(select from pg_available_extensions where name='pg_cron') then
    raise notice 'pg_cron unavailable. Auto-confirmation runs on read and close.';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('fnb-timesheet-auto-confirm','* * * * *','select private.sheet_expire_due();');
exception when others then
  raise warning 'Cannot schedule timesheet auto-confirmation (%). Read and close fallback enabled.',sqlerrm;
end $$;

commit;
