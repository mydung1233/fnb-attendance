begin;
do $$
declare
  admin_id uuid := gen_random_uuid();
  manager_id uuid := gen_random_uuid();
  employee_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  other_branch uuid := gen_random_uuid();
  department uuid := gen_random_uuid();
  day date := current_date-2;
  system_post uuid;
  branch_post uuid;
  targeted_post uuid;
  draft uuid;
  edited_at timestamptz;
  published timestamptz;
  image_path text := manager_id::text || '/news-test';
begin
  insert into auth.users(id,email) values (admin_id,'news-admin@example.test'),(manager_id,'news-manager@example.test'),
    (employee_id,'news-staff@example.test'),(outsider_id,'news-other@example.test');
  update public.profiles set role='ADMIN' where id=admin_id;
  update public.profiles set role='MANAGER' where id=manager_id;
  insert into public.branches(id,branch_code,name,latitude,longitude) values
    (branch,'NEWS1','News branch',10,106),(other_branch,'NEWS2','Other branch',10,106);
  insert into public.departments(id,code,name) values(department,'NEWS','News department');
  insert into public.employees(user_id,employee_code,employment_type,start_date,department_id) values
    (manager_id,'NEWS-M','FULL_TIME',day,null),(employee_id,'NEWS-E','FULL_TIME',day,department),
    (outsider_id,'NEWS-O','FULL_TIME',day,department);
  insert into public.branch_assignments(user_id,branch_id,assigned_at) values
    (manager_id,branch,day),(employee_id,branch,day),(outsider_id,other_branch,day);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  system_post := public.news_save(null,null,'System','Rules','RULES','SYSTEM',null,null,null,true,false,true,true);
  perform set_config('request.jwt.claim.sub',manager_id::text,true);
  begin
    perform public.news_save(null,null,'Denied','Body','NOTICE','BRANCH',other_branch,null,null,false,false,false,true);
    raise exception 'Cross-branch publication accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.news_save(null,null,'Denied','Body','NOTICE','SYSTEM',null,null,null,false,false,false,true);
    raise exception 'Manager system publication accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.news_action(system_post,null,'ARCHIVE');
    raise exception 'Manager system withdrawal accepted';
  exception when insufficient_privilege then null; end;
  insert into storage.objects(bucket_id,name) values ('announcement-images',image_path);
  branch_post := public.news_save(null,null,'Branch','Body','NOTICE','BRANCH',branch,null,null,false,false,true,true);
  targeted_post := public.news_save(null,null,'Department','Body','GUIDE','DEPARTMENT',branch,department,image_path,false,true,true,true);
  draft := public.news_save(null,null,'Draft','','NOTICE','BRANCH',branch,null,null,false,false,true,false);
  select updated_at,published_at into edited_at,published from public.internal_announcements where id=targeted_post;
  perform public.news_save(targeted_post,edited_at,'Updated','Body','GUIDE','DEPARTMENT',branch,department,image_path,false,true,true,true);
  if (select published_at from public.internal_announcements where id=targeted_post) is distinct from published then
    raise exception 'Edit replaced publication time';
  end if;
  perform set_config('request.jwt.claim.sub',employee_id::text,true);
  if public.news_unread_count() <> 3 or exists(select from public.internal_announcements where id=draft)
    or (select item->>'id' from public.news_feed(null,'ALL',null,false,0) limit 1) is distinct from system_post::text
    or not exists(select from storage.objects where name=image_path)
    or (select count(*) from public.announcement_notifications where announcement_id=targeted_post) <> 1 then
    raise exception 'Recipient visibility, ordering, image access or notification mismatch';
  end if;
  perform public.news_mark_read(targeted_post);
  perform public.news_mark_read(targeted_post);
  perform public.news_mark_read(draft);
  if public.news_unread_count() <> 2 or (select count(*) from public.announcement_reads) <> 1 then
    raise exception 'Duplicate or unrelated read';
  end if;
  begin
    perform public.news_readership(targeted_post,0);
    raise exception 'Employee accessed readership';
  exception when insufficient_privilege then null; end;
  begin
    perform public.news_save(targeted_post,edited_at,'Denied','Body','GUIDE','DEPARTMENT',branch,department,null,false,false,false,true);
    raise exception 'Employee edited announcement';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider_id::text,true);
  if public.news_unread_count() <> 1 or exists(select from public.internal_announcements where id in (targeted_post,branch_post))
    or exists(select from storage.objects where name=image_path)
    or exists(select from public.announcement_notifications where announcement_id=targeted_post) then
    raise exception 'Cross-branch audience leak';
  end if;
  perform set_config('request.jwt.claim.sub',manager_id::text,true);
  if not exists(select from public.news_readership(targeted_post,0) where eligible_count=1 and read_count=1) then
    raise exception 'Incorrect readership totals';
  end if;
  reset role;
  update public.employees set department_id=null where user_id=employee_id;
  set local role authenticated;
  if exists(select from public.news_readership(targeted_post,0)) then raise exception 'Former recipient counted'; end if;
  select updated_at into edited_at from public.internal_announcements where id=branch_post;
  perform public.news_action(branch_post,edited_at,'ARCHIVE');
  if not exists(select from public.announcement_history where announcement_id=branch_post and action='ARCHIVE') then
    raise exception 'Missing publication audit';
  end if;
  perform set_config('request.jwt.claim.sub',employee_id::text,true);
  if public.news_unread_count() <> 1
    or exists(select from public.internal_announcements where id in (targeted_post,branch_post))
    or exists(select from public.announcement_notifications where announcement_id in (targeted_post,branch_post)) then
    raise exception 'Archived or reassigned recipient access retained';
  end if;
end;
$$;
rollback;
