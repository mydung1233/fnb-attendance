begin;

create table public.internal_announcements (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id),
  author_name text not null,
  author_role public.app_role not null,
  editor_id uuid not null references public.profiles(id),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  content text not null check (char_length(btrim(content))<=12000 and (published_at is null or char_length(btrim(content))>0)),
  category text not null check (category in ('NOTICE','RULES','GUIDE','EVENT','OTHER')),
  audience text not null check (audience in ('SYSTEM','BRANCH','DEPARTMENT')),
  branch_id uuid references public.branches(id),
  department_id uuid references public.departments(id),
  audience_label text not null,
  image_path text,
  pinned boolean not null default false,
  important boolean not null default false,
  notify boolean not null default false,
  status text not null check (status in ('DRAFT','PUBLISHED','ARCHIVED')),
  published_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((audience='SYSTEM' and branch_id is null and department_id is null)
    or (audience='BRANCH' and branch_id is not null and department_id is null)
    or (audience='DEPARTMENT' and branch_id is not null and department_id is not null)),
  check ((status='PUBLISHED' and published_at is not null) or (status='DRAFT' and published_at is null) or status='ARCHIVED')
);
create index internal_announcements_feed on public.internal_announcements(pinned desc,published_at desc,id)
  where status='PUBLISHED';
create index internal_announcements_scope on public.internal_announcements(branch_id,updated_at desc);
create unique index internal_announcements_image on public.internal_announcements(image_path) where image_path is not null;

create table public.announcement_reads (
  announcement_id uuid not null references public.internal_announcements(id),
  reader_id uuid not null references public.profiles(id),
  first_read_at timestamptz not null default clock_timestamp(),
  primary key (announcement_id,reader_id)
);
create index announcement_reads_reader on public.announcement_reads(reader_id,announcement_id);
create table public.announcement_history (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.internal_announcements(id),
  actor_id uuid not null references public.profiles(id),
  actor_name text not null,
  action text not null check (action in ('CREATE','EDIT','PUBLISH','ARCHIVE','PIN','UNPIN')),
  occurred_at timestamptz not null default clock_timestamp()
);
create index announcement_history_entry on public.announcement_history(announcement_id,occurred_at desc);

-- Durable in-app events share the existing notification center and read marker.
-- They are independent of the shift delivery queue and create no push jobs.
create table public.announcement_notifications (
  announcement_id uuid not null references public.internal_announcements(id),
  user_id uuid not null references public.profiles(id),
  created_at timestamptz not null,
  title text not null,
  body text not null,
  primary key (announcement_id,user_id)
);
create index announcement_notifications_inbox on public.announcement_notifications(user_id,created_at desc);

create function private.news_manager(p_branch uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select public.phase3_is_admin() or (p_branch is not null and public.phase3_can_manage_branch(p_branch));
$$;

create function private.news_eligible(p_branch uuid,p_department uuid,p_user uuid default null)
returns table(user_id uuid,full_name text) language sql stable set search_path=pg_catalog as $$
  select e.user_id,coalesce(nullif(btrim(p.full_name),''),e.employee_code)
  from public.employees e join public.profiles p on p.id=e.user_id
  where e.is_active and p.role in ('EMPLOYEE','MANAGER')
    and e.start_date<=(now() at time zone 'Asia/Ho_Chi_Minh')::date
    and (p_user is null or e.user_id=p_user)
    and (p_department is null or e.department_id=p_department)
    and (p_branch is null or exists (
      select from public.branch_assignments b where b.user_id=e.user_id and b.branch_id=p_branch
        and b.ended_at is null and b.assigned_at<=(now() at time zone 'Asia/Ho_Chi_Minh')::date
    ));
$$;

create function private.news_recipient(p_branch uuid,p_department uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select auth.uid() is not null and exists(select from private.news_eligible(p_branch,p_department,auth.uid()));
$$;

alter table public.internal_announcements enable row level security;
alter table public.announcement_reads enable row level security;
alter table public.announcement_history enable row level security;
alter table public.announcement_notifications enable row level security;
revoke all on public.internal_announcements,public.announcement_reads,public.announcement_history,public.announcement_notifications
  from public,anon,authenticated,service_role;
grant select on public.internal_announcements,public.announcement_reads,public.announcement_history,public.announcement_notifications to authenticated;
create policy internal_announcements_view on public.internal_announcements for select to authenticated
using (private.news_manager(branch_id) or (status='PUBLISHED' and private.news_recipient(branch_id,department_id)));
create policy announcement_reads_own on public.announcement_reads for select to authenticated using (
  reader_id=(select auth.uid()) and exists(select from public.internal_announcements a where a.id=announcement_id)
);
create policy announcement_history_management on public.announcement_history for select to authenticated using (
  exists(select from public.internal_announcements a where a.id=announcement_id and private.news_manager(a.branch_id))
);
create policy announcement_notifications_own on public.announcement_notifications for select to authenticated using (
  user_id=(select auth.uid()) and exists(select from public.internal_announcements a where a.id=announcement_id
    and a.status='PUBLISHED' and private.news_recipient(a.branch_id,a.department_id))
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('announcement-images','announcement-images',false,6291456,array['image/jpeg','image/png','image/webp']);

create function private.news_unused_image(p_path text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select split_part(p_path,'/',1)=auth.uid()::text
    and not exists(select from public.internal_announcements a where a.image_path=p_path);
$$;

create policy announcement_images_upload on storage.objects for insert to authenticated with check (
  bucket_id='announcement-images' and split_part(name,'/',1)=auth.uid()::text
  and name ~ '^[0-9a-f-]+/[0-9a-z-]+$'
  and (public.phase3_is_admin() or exists(select from public.branch_assignments b
    where b.user_id=auth.uid() and b.ended_at is null and public.phase3_can_manage_branch(b.branch_id)))
);
create policy announcement_images_read on storage.objects for select to authenticated using (
  bucket_id='announcement-images' and (exists(select from public.internal_announcements a where a.image_path=name)
    or private.news_unused_image(name))
);
create policy announcement_images_cleanup on storage.objects for delete to authenticated using (
  bucket_id='announcement-images' and private.news_unused_image(name) and created_at<now()-interval '48 hours'
);

create function public.news_save(p_id uuid,p_expected timestamptz,p_title text,p_content text,p_category text,
  p_audience text,p_branch uuid,p_department uuid,p_image text,p_pinned boolean,p_important boolean,p_notify boolean,p_publish boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare
  uid uuid:=auth.uid();
  actor public.profiles%rowtype;
  previous public.internal_announcements%rowtype;
  saved public.internal_announcements%rowtype;
  branch_label text;
  department_label text;
  next_status text;
  publication timestamptz;
  editor text;
begin
  select * into actor from public.profiles p where p.id=uid for share;
  if not found or not private.news_manager(p_branch) then
    raise exception 'Bạn không có quyền đăng bài cho đối tượng này.' using errcode='42501';
  end if;
  if p_id is not null then
    select * into previous from public.internal_announcements a where a.id=p_id for update;
    if not found or not private.news_manager(previous.branch_id) then
      raise exception 'Bạn không có quyền chỉnh sửa bài viết này.' using errcode='42501';
    end if;
    if previous.updated_at is distinct from p_expected or previous.status='ARCHIVED' then
      raise exception 'Bài viết đã thay đổi. Hãy tải lại trước khi lưu.' using errcode='40001';
    end if;
    if previous.status='PUBLISHED' and (not coalesce(p_publish,false) or
      (previous.audience,previous.branch_id,previous.department_id) is distinct from (p_audience,p_branch,p_department)) then
      raise exception 'Đối tượng nhận của bài đã đăng được giữ nguyên.' using errcode='22023';
    end if;
  end if;
  if coalesce(char_length(btrim(p_title)),0) not between 1 and 160
    or p_content is null or char_length(btrim(p_content))>12000 or (p_publish and char_length(btrim(p_content))=0)
    or p_category is null or p_category not in ('NOTICE','RULES','GUIDE','EVENT','OTHER')
    or p_audience is null or p_audience not in ('SYSTEM','BRANCH','DEPARTMENT')
    or (p_audience='SYSTEM')<>(p_branch is null) or (p_audience='DEPARTMENT')<>(p_department is not null) then
    raise exception 'Kiểm tra tiêu đề, nội dung, danh mục và đối tượng nhận.' using errcode='22023';
  end if;
  if p_branch is not null then
    select name into branch_label from public.branches where id=p_branch and (is_active or previous.branch_id=p_branch);
    if not found then raise exception 'Chi nhánh không khả dụng.' using errcode='22023'; end if;
  end if;
  if p_department is not null then
    select name into department_label from public.departments where id=p_department and (is_active or previous.department_id=p_department);
    if not found then raise exception 'Bộ phận không khả dụng.' using errcode='22023'; end if;
  end if;
  if p_image is not null and p_image is distinct from previous.image_path and
    (split_part(p_image,'/',1)<>uid::text or not exists(select from storage.objects o
      where o.bucket_id='announcement-images' and o.name=p_image and o.created_at>now()-interval '24 hours')) then
    raise exception 'Ảnh đính kèm không hợp lệ. Hãy chọn lại ảnh.' using errcode='22023';
  end if;
  next_status:=case when p_publish then 'PUBLISHED' else 'DRAFT' end;
  publication:=case when p_publish then coalesce(previous.published_at,clock_timestamp()) end;
  editor:=coalesce(nullif(btrim(actor.full_name),''),'Tài khoản nội bộ');
  insert into public.internal_announcements(id,author_id,author_name,author_role,editor_id,title,content,category,
    audience,branch_id,department_id,audience_label,image_path,pinned,important,notify,status,published_at)
  values(coalesce(p_id,gen_random_uuid()),uid,editor,actor.role,uid,btrim(p_title),btrim(p_content),p_category,
    p_audience,p_branch,p_department,coalesce(concat_ws(' · ',branch_label,department_label),''),p_image,
    coalesce(p_pinned,false),coalesce(p_important,false),coalesce(previous.notify and previous.status='PUBLISHED',false)
      or (previous.published_at is null and coalesce(p_notify,false)),next_status,publication)
  on conflict(id) do update set editor_id=excluded.editor_id,title=excluded.title,content=excluded.content,category=excluded.category,
    audience=excluded.audience,branch_id=excluded.branch_id,department_id=excluded.department_id,audience_label=excluded.audience_label,
    image_path=excluded.image_path,pinned=excluded.pinned,important=excluded.important,notify=excluded.notify,
    status=excluded.status,published_at=excluded.published_at,updated_at=clock_timestamp()
  returning * into saved;
  if saved.published_at is not null and previous.published_at is null and saved.notify then
    insert into public.announcement_notifications(announcement_id,user_id,created_at,title,body)
      select saved.id,e.user_id,saved.published_at,
        case when saved.important then 'Thông báo nội bộ quan trọng' else 'Bảng tin nội bộ mới' end,
        format('%s vừa đăng bài viết: %s',saved.author_name,saved.title)
      from private.news_eligible(saved.branch_id,saved.department_id) e
      on conflict do nothing;
  end if;
  insert into public.announcement_history(announcement_id,actor_id,actor_name,action) values
    (saved.id,uid,editor,case when saved.published_at is not null and previous.published_at is null then 'PUBLISH'
      when previous.id is null then 'CREATE' else 'EDIT' end);
  return saved.id;
end;
$$;

create function public.news_action(p_id uuid,p_expected timestamptz,p_action text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare a public.internal_announcements%rowtype; editor text;
begin
  select * into a from public.internal_announcements where id=p_id for update;
  if not found or not private.news_manager(a.branch_id) then raise exception 'Bạn không có quyền quản lý bài viết.' using errcode='42501'; end if;
  if a.updated_at is distinct from p_expected or a.status='ARCHIVED'
    or p_action is null or p_action not in ('ARCHIVE','PIN','UNPIN')
    or (p_action<>'ARCHIVE' and (a.status<>'PUBLISHED' or a.pinned=(p_action='PIN'))) then
    raise exception 'Bài viết đã thay đổi. Hãy tải lại danh sách.' using errcode='40001';
  end if;
  select coalesce(nullif(btrim(full_name),''),'Tài khoản nội bộ') into editor from public.profiles where id=auth.uid();
  update public.internal_announcements set status=case when p_action='ARCHIVE' then 'ARCHIVED' else status end,
    pinned=case when p_action='PIN' then true when p_action='UNPIN' then false else pinned end,
    editor_id=auth.uid(),updated_at=clock_timestamp() where id=p_id;
  insert into public.announcement_history(announcement_id,actor_id,actor_name,action) values(p_id,auth.uid(),editor,p_action);
end;
$$;

create function public.news_mark_read(p_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not exists(select from public.internal_announcements a where a.id=p_id and a.status='PUBLISHED'
    and private.news_recipient(a.branch_id,a.department_id)) then return; end if;
  insert into public.announcement_reads(announcement_id,reader_id) values(p_id,auth.uid()) on conflict do nothing;
end;
$$;

create function public.news_unread_count()
returns bigint language sql stable security definer set search_path=pg_catalog as $$
  select count(*) from public.internal_announcements a where a.status='PUBLISHED'
    and private.news_recipient(a.branch_id,a.department_id)
    and not exists(select from public.announcement_reads r where r.announcement_id=a.id and r.reader_id=auth.uid());
$$;

create function public.news_feed(p_category text,p_mode text,p_search text,p_manage boolean,p_offset integer)
returns table(item jsonb,first_read_at timestamptz,eligible_count bigint,read_count bigint)
language sql stable security definer set search_path=pg_catalog as $$
  with page as materialized (
    select a.*,r.first_read_at from public.internal_announcements a
    left join public.announcement_reads r on r.announcement_id=a.id and r.reader_id=auth.uid()
    where (case when p_manage then private.news_manager(a.branch_id)
      else a.status='PUBLISHED' and (private.news_recipient(a.branch_id,a.department_id) or private.news_manager(a.branch_id)) end)
      and (p_category is null or a.category=p_category)
      and (p_mode is null or p_mode='ALL' or p_mode=a.status or (p_mode='PINNED' and a.pinned)
        or (p_mode='UNREAD' and r.first_read_at is null and private.news_recipient(a.branch_id,a.department_id)))
      and (nullif(btrim(p_search),'') is null or strpos(lower(a.title || ' ' || a.content),lower(btrim(p_search)))>0)
    order by case when not p_manage then a.pinned end desc,
      case when p_manage then a.updated_at else a.published_at end desc,a.id
    offset greatest(0,p_offset) limit 25
  )
  select (to_jsonb(a)-'first_read_at'-'content') || jsonb_build_object('content',left(a.content,270),
    'recipient',private.news_recipient(a.branch_id,a.department_id)),a.first_read_at,
    stats.eligible_count,stats.read_count from page a left join lateral (
      select count(*) as eligible_count,count(r.reader_id) as read_count
      from private.news_eligible(a.branch_id,a.department_id) e
      left join public.announcement_reads r on r.announcement_id=a.id and r.reader_id=e.user_id
      where p_manage and a.published_at is not null
  ) stats on p_manage
  order by case when not p_manage then a.pinned end desc,
    case when p_manage then a.updated_at else a.published_at end desc,a.id;
$$;

create function public.news_readership(p_id uuid,p_offset integer)
returns table(user_id uuid,full_name text,first_read_at timestamptz,eligible_count bigint,read_count bigint)
language plpgsql stable security definer set search_path=pg_catalog as $$
declare a public.internal_announcements%rowtype;
begin
  select * into a from public.internal_announcements where id=p_id;
  if not found or not private.news_manager(a.branch_id) then raise exception 'Bạn không có quyền xem danh sách người đọc.' using errcode='42501'; end if;
  if a.published_at is null then return; end if;
  return query select e.user_id,e.full_name,r.first_read_at,count(*) over (),count(r.reader_id) over ()
    from private.news_eligible(a.branch_id,a.department_id) e
    left join public.announcement_reads r on r.announcement_id=a.id and r.reader_id=e.user_id
    order by e.full_name,e.user_id offset greatest(0,p_offset) limit 50;
end;
$$;

create function public.news_stale_uploads()
returns table(path text) language sql stable security definer set search_path=pg_catalog as $$
  select o.name from storage.objects o where o.bucket_id='announcement-images'
    and split_part(o.name,'/',1)=auth.uid()::text
    and o.created_at<now()-interval '48 hours' and private.news_unused_image(o.name)
  order by o.created_at,o.name limit 50;
$$;

revoke all on function private.news_manager(uuid),private.news_eligible(uuid,uuid,uuid),private.news_recipient(uuid,uuid),
  private.news_unused_image(text),public.news_save(uuid,timestamptz,text,text,text,text,uuid,uuid,text,boolean,boolean,boolean,boolean),
  public.news_action(uuid,timestamptz,text),public.news_mark_read(uuid),public.news_unread_count(),
  public.news_feed(text,text,text,boolean,integer),public.news_readership(uuid,integer),public.news_stale_uploads() from public,anon,authenticated,service_role;
grant execute on function private.news_manager(uuid),private.news_recipient(uuid,uuid),private.news_unused_image(text),
  public.news_save(uuid,timestamptz,text,text,text,text,uuid,uuid,text,boolean,boolean,boolean,boolean),
  public.news_action(uuid,timestamptz,text),public.news_mark_read(uuid),public.news_unread_count(),
  public.news_feed(text,text,text,boolean,integer),public.news_readership(uuid,integer),public.news_stale_uploads() to authenticated;

commit;
