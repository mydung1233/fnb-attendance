-- One transactional statement. The Supabase runner wraps the migration and
-- its history write in a transaction. No internal BEGIN/COMMIT commands.
do $boundary$
declare
  boundary_owner oid;
  app_role oid;
  role_path record;
  context_table regclass;
  attendance_table regclass;
  server_version integer := pg_catalog.current_setting('server_version_num')::integer;
  creator_role oid;
  hosted_creator boolean;
  bootstrap_membership jsonb;
  app_roles constant name[] := array['anon', 'authenticated', 'service_role', 'authenticator']::name[];
  attendance_tables regclass[];
  private_helpers regprocedure[];
  read_rpcs regprocedure[];
  original_lock_timeout text := pg_catalog.current_setting('lock_timeout');
  original_search_path text := pg_catalog.current_setting('search_path');
begin
  perform pg_catalog.set_config('lock_timeout', '3s', true);
  perform pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);

  select oid, server_version between 170000 and 179999
    and rolname = 'postgres' and not rolsuper and rolcreaterole and rolcanlogin
  into strict creator_role, hosted_creator
  from pg_catalog.pg_roles where rolname = current_user;

  if hosted_creator then
    if (session_user <> 'postgres' and (
      session_user <> 'cli_login_postgres' or not exists (
        select 1 from pg_catalog.pg_roles login
        where login.rolname = session_user and login.rolcanlogin
          and not (login.rolsuper or login.rolinherit or login.rolcreaterole
            or login.rolcreatedb or login.rolreplication or login.rolbypassrls)
          and (select count(*) from pg_catalog.pg_auth_members m
            where m.member = login.oid and m.roleid = creator_role) = 1
          and exists (select 1 from pg_catalog.pg_auth_members m
            where m.member = login.oid and m.roleid = creator_role and m.grantor = 10
              and m.set_option and not m.inherit_option and not m.admin_option)
      )
    )) or pg_catalog.current_setting('createrole_self_grant', true) is distinct from ''
      or not exists (select 1 from pg_catalog.pg_roles where oid = 10 and rolsuper and oid <> creator_role)
      or not pg_catalog.has_schema_privilege(creator_role, 'private', 'USAGE')
      or not pg_catalog.has_schema_privilege(creator_role, 'private', 'CREATE') then
      raise exception 'Unsupported attendance hosted creator connection, bootstrap identity, or self-grant setting';
    end if;
  elsif not (
    server_version between 150000 and 159999 and session_user = current_user
    and exists (select 1 from pg_catalog.pg_roles where oid = creator_role and rolsuper)
    and pg_catalog.current_database() ~ '^phase4a_test_[a-z0-9_]+$'
    and pg_catalog.inet_server_addr() = '127.0.0.1'::inet
    and pg_catalog.inet_client_addr() = '127.0.0.1'::inet
    and exists (select 1 from pg_catalog.pg_database
      where datname = pg_catalog.current_database() and datdba = creator_role
        and pg_catalog.shobj_description(oid, 'pg_database') = 'Phase 4A disposable native PostgreSQL fixture only')
  ) is true then
    raise exception 'Unsupported attendance migration principal or PostgreSQL version';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'attendance_boundary_owner') then
    raise exception 'Attendance boundary owner already exists';
  end if;

  revoke all on function public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea)
    from public, anon, authenticated, service_role;
  drop function public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea) restrict;

  revoke all on function public.attendance_close_overdue(uuid)
    from public, anon, authenticated, service_role;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticator') then
    revoke all on function public.attendance_close_overdue(uuid) from authenticator;
  end if;

  create role attendance_boundary_owner
    nologin noinherit nobypassrls nocreaterole nocreatedb noreplication nosuperuser;
  select oid into strict boundary_owner from pg_catalog.pg_roles where rolname = 'attendance_boundary_owner';
  if hosted_creator then
    -- OID 10 is PostgreSQL's bootstrap superuser identity, independent of its name.
    select to_jsonb(m) into bootstrap_membership from pg_catalog.pg_auth_members m
    where m.roleid = boundary_owner and m.member = creator_role and m.grantor = 10
      and m.admin_option and not m.inherit_option and not m.set_option;
    if bootstrap_membership is null or (
      select count(*) from pg_catalog.pg_auth_members where roleid = boundary_owner or member = boundary_owner
    ) <> 1 then
      raise exception 'Unexpected attendance bootstrap membership';
    end if;

    -- Parse PG16+ membership syntax only on the supported PostgreSQL 17 path.
    execute 'grant attendance_boundary_owner to current_user
      with admin false, inherit false, set true granted by current_user';
    if not exists (select 1 from pg_catalog.pg_auth_members m
      where m.roleid = boundary_owner and m.member = creator_role and m.grantor = creator_role
        and not m.admin_option and not m.inherit_option and m.set_option)
      or not exists (select 1 from pg_catalog.pg_auth_members m
        where m.roleid = boundary_owner and to_jsonb(m) = bootstrap_membership)
      or (select count(*) from pg_catalog.pg_auth_members
        where roleid = boundary_owner or member = boundary_owner) <> 2 then
      raise exception 'Unexpected attendance temporary transfer membership';
    end if;
  end if;
  grant usage, create on schema private to attendance_boundary_owner;

  create sequence private.attendance_context_version_seq
    as bigint minvalue 1 start with 1 no cycle cache 1;

  -- A volatile default gives each existing row a new version without firing
  -- existing audit triggers or changing timestamps. Drop it before publication.
  alter table public.profiles
    add column attendance_context_version bigint not null
      default pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
      check (attendance_context_version > 0);
  alter table public.profiles alter column attendance_context_version drop default;

  alter table public.employees
    add column attendance_context_version bigint not null
      default pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
      check (attendance_context_version > 0);
  alter table public.employees alter column attendance_context_version drop default;

  alter table public.branches
    add column attendance_context_version bigint not null
      default pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
      check (attendance_context_version > 0);
  alter table public.branches alter column attendance_context_version drop default;

  alter table public.branch_assignments
    add column attendance_context_version bigint not null
      default pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
      check (attendance_context_version > 0);
  alter table public.branch_assignments alter column attendance_context_version drop default;

  alter table public.work_schedules
    add column attendance_context_version bigint not null
      default pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
      check (attendance_context_version > 0);
  alter table public.work_schedules alter column attendance_context_version drop default;

  create function private.attendance_version_context_row()
  returns trigger language plpgsql security definer
  set search_path = pg_catalog, pg_temp as $$
  declare
    changed boolean;
  begin
    if tg_table_schema <> 'public' or tg_table_name not in (
      'profiles', 'employees', 'branches', 'branch_assignments', 'work_schedules'
    ) then
      raise exception 'Unsupported attendance context relation';
    end if;
    if tg_op = 'INSERT' then
      changed := true;
    else
      case tg_table_name
        when 'profiles' then
          changed := (new.id, new.role) is distinct from (old.id, old.role);
        when 'employees' then
          changed := (new.user_id, new.is_active, new.start_date)
            is distinct from (old.user_id, old.is_active, old.start_date);
        when 'branches' then
          changed := (new.id, new.is_active, new.latitude, new.longitude, new.attendance_radius_m,
            new.wifi_verification_enabled, new.wifi_public_ipv4)
            is distinct from (old.id, old.is_active, old.latitude, old.longitude, old.attendance_radius_m,
            old.wifi_verification_enabled, old.wifi_public_ipv4);
        when 'branch_assignments' then
          changed := (new.id, new.user_id, new.branch_id, new.assigned_at, new.ended_at)
            is distinct from (old.id, old.user_id, old.branch_id, old.assigned_at, old.ended_at);
        when 'work_schedules' then
          changed := (new.id, new.employee_id, new.branch_id, new.shift_id, new.work_date,
            new.status, new.scheduled_start_at, new.scheduled_end_at)
            is distinct from (old.id, old.employee_id, old.branch_id, old.shift_id, old.work_date,
            old.status, old.scheduled_start_at, old.scheduled_end_at);
        else
          raise exception 'Unsupported attendance context relation';
      end case;
    end if;

    if changed then
      new.attendance_context_version := pg_catalog.nextval('private.attendance_context_version_seq'::regclass);
    else
      new.attendance_context_version := old.attendance_context_version;
    end if;
    return new;
  end;
  $$;

  create trigger attendance_version_context before insert or update on public.profiles
    for each row execute function private.attendance_version_context_row();
  create trigger attendance_version_context before insert or update on public.employees
    for each row execute function private.attendance_version_context_row();
  create trigger attendance_version_context before insert or update on public.branches
    for each row execute function private.attendance_version_context_row();
  create trigger attendance_version_context before insert or update on public.branch_assignments
    for each row execute function private.attendance_version_context_row();
  create trigger attendance_version_context before insert or update on public.work_schedules
    for each row execute function private.attendance_version_context_row();

  alter table private.attendance_challenges
    add column protocol_version smallint not null default 1,
    alter column nonce_digest drop not null,
    add constraint attendance_challenge_protocol_nonce check (
      (protocol_version = 1 and nonce_digest is not null and octet_length(nonce_digest) = 32)
      or (protocol_version = 2 and nonce_digest is null)
    );
  alter table private.attendance_challenges alter column protocol_version drop default;

  create function private.attendance_protect_challenge()
  returns trigger language plpgsql
  set search_path = pg_catalog, pg_temp as $$
  begin
    if tg_op = 'UPDATE' then
      if old.consumed_at is null and new.consumed_at is not null
        and (new.id, new.request_id, new.policy_version, new.protocol_version, new.nonce_digest,
          new.context_digest, new.issued_at, new.expires_at)
          is not distinct from
          (old.id, old.request_id, old.policy_version, old.protocol_version, old.nonce_digest,
          old.context_digest, old.issued_at, old.expires_at) then
        return new;
      end if;
    end if;
    raise exception 'Attendance challenge history is immutable' using errcode = '23514';
  end;
  $$;

  create trigger attendance_challenge_history before update or delete on private.attendance_challenges
    for each row execute function private.attendance_protect_challenge();

  create table private.attendance_security_control (
    singleton boolean primary key check (singleton),
    activation_enabled boolean not null default false,
    context_epoch bigint not null check (context_epoch > 0),
    constraint attendance_activation_hard_disabled check (not activation_enabled)
  );
  alter table private.attendance_security_control enable row level security;

  insert into private.attendance_security_control(singleton, context_epoch)
  values (true, pg_catalog.nextval('private.attendance_context_version_seq'::regclass));

  alter table private.attendance_trusted_verifiers
    add column enabled boolean not null default false,
    add column status_version bigint not null
      default pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
      check (status_version > 0),
    add constraint attendance_verifier_hard_disabled check (not enabled);
  alter table private.attendance_trusted_verifiers alter column status_version drop default;

  create function private.attendance_advance_policy_epoch()
  returns trigger language plpgsql security definer
  set search_path = pg_catalog, pg_temp as $$
  begin
    update private.attendance_security_control
    set context_epoch = pg_catalog.nextval('private.attendance_context_version_seq'::regclass)
    where singleton;
    if not found then
      raise exception 'Attendance security control missing';
    end if;
    return null;
  end;
  $$;

  -- BEFORE STATEMENT takes the control lock before policy tuple/index work.
  create trigger attendance_policy_publication before insert on private.attendance_policy_versions
    for each statement execute function private.attendance_advance_policy_epoch();

  revoke all on table private.attendance_security_control from public, anon, authenticated, service_role;
  revoke all on sequence private.attendance_context_version_seq from public, anon, authenticated, service_role;
  revoke all on function private.attendance_version_context_row(), private.attendance_protect_challenge(),
    private.attendance_advance_policy_epoch() from public, anon, authenticated, service_role;

  if (select count(*) from private.attendance_security_control where singleton and not activation_enabled) <> 1 then
    raise exception 'Attendance control singleton was not seeded disabled';
  end if;

  alter table private.attendance_security_control owner to attendance_boundary_owner;
  alter sequence private.attendance_context_version_seq owner to attendance_boundary_owner;
  alter function private.attendance_version_context_row() owner to attendance_boundary_owner;
  alter function private.attendance_protect_challenge() owner to attendance_boundary_owner;
  alter function private.attendance_advance_policy_epoch() owner to attendance_boundary_owner;
  revoke create on schema private from attendance_boundary_owner;
  if hosted_creator then
    execute 'revoke attendance_boundary_owner from current_user granted by current_user restrict';
  end if;

  if (select count(*) from pg_catalog.pg_auth_members
    where roleid = boundary_owner or member = boundary_owner) <> case when hosted_creator then 1 else 0 end
    or (hosted_creator and not exists (select 1 from pg_catalog.pg_auth_members m
      where m.roleid = boundary_owner and to_jsonb(m) = bootstrap_membership)) then
    raise exception 'Unexpected final attendance boundary membership';
  end if;
  if not exists (select 1 from pg_catalog.pg_roles where oid = boundary_owner and not (
    rolcanlogin or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolsuper
  )) or not pg_catalog.has_schema_privilege(boundary_owner, 'private', 'USAGE')
    or pg_catalog.has_schema_privilege(boundary_owner, 'private', 'CREATE') then
    raise exception 'Attendance boundary owner has unexpected attributes or schema privileges';
  end if;
  if (select count(*) from pg_catalog.pg_shdepend
    where refclassid = 'pg_catalog.pg_authid'::regclass and refobjid = boundary_owner and deptype = 'o') <> 5
    or exists (
      select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and (n.nspname in ('public', 'private') or c.oid = 'auth.users'::regclass)
        and c.oid <> 'private.attendance_security_control'::regclass
        and (pg_catalog.has_table_privilege(boundary_owner, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          or pg_catalog.has_any_column_privilege(boundary_owner, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
          or case when server_version >= 170000
            then pg_catalog.has_table_privilege(boundary_owner, c.oid, 'MAINTAIN') else false end)
  ) then
    raise exception 'Unexpected attendance boundary object ownership or application table privilege';
  end if;

  -- Compare complete signatures including overloads. Check the prefix across
  -- schemas as well as the known objects. Renamed wrappers require inventory.
  if exists (
    select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname not in ('pg_catalog', 'information_schema') and p.proname ~ '^attendance_'
      and p.oid <> all(array[
        'public.attendance_close_overdue(uuid)'::regprocedure,
        'public.attendance_read_requests(timestamptz,integer)'::regprocedure,
        'public.attendance_read_session_audit(uuid)'::regprocedure,
        'private.attendance_preserve_history()'::regprocedure,
        'private.attendance_lock_actor(uuid)'::regprocedure,
        'private.attendance_context_digest(public.work_schedules,public.branches,uuid)'::regprocedure,
        'private.attendance_close_overdue_locked(uuid,timestamptz)'::regprocedure,
        'private.attendance_response(private.attendance_requests)'::regprocedure,
        'private.attendance_protect_schedule()'::regprocedure,
        'private.attendance_version_context_row()'::regprocedure,
        'private.attendance_protect_challenge()'::regprocedure,
        'private.attendance_advance_policy_epoch()'::regprocedure
      ]::oid[])
  ) then
    raise exception 'Unexpected attendance function or overload';
  end if;

  attendance_tables := array[
    'public.attendance_sessions'::regclass, 'private.attendance_policy_versions'::regclass,
    'private.attendance_requests'::regclass, 'private.attendance_challenges'::regclass,
    'private.attendance_trusted_verifiers'::regclass, 'private.attendance_provider_transactions'::regclass,
    'private.attendance_verification_results'::regclass, 'private.attendance_session_audit'::regclass,
    'private.attendance_security_control'::regclass
  ];
  private_helpers := array[
    'private.attendance_preserve_history()'::regprocedure,
    'private.attendance_lock_actor(uuid)'::regprocedure,
    'private.attendance_context_digest(public.work_schedules,public.branches,uuid)'::regprocedure,
    'private.attendance_close_overdue_locked(uuid,timestamptz)'::regprocedure,
    'private.attendance_response(private.attendance_requests)'::regprocedure,
    'private.attendance_protect_schedule()'::regprocedure,
    'private.attendance_version_context_row()'::regprocedure,
    'private.attendance_protect_challenge()'::regprocedure,
    'private.attendance_advance_policy_epoch()'::regprocedure
  ];
  read_rpcs := array['public.attendance_read_requests(timestamptz,integer)'::regprocedure,
    'public.attendance_read_session_audit(uuid)'::regprocedure];

  -- Check direct ACLs even when schema access currently hides an object.
  if exists (
    select 1 from pg_catalog.pg_proc p
    cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
    where (p.oid = any(private_helpers::oid[]) or p.oid = 'public.attendance_close_overdue(uuid)'::regprocedure)
      and a.grantee <> p.proowner
  ) or exists (
    select 1 from pg_catalog.pg_proc p
    cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
    where p.oid = any(read_rpcs::oid[]) and a.grantee <> p.proowner
      and (a.grantee <> 'authenticated'::regrole or a.is_grantable)
  ) or exists (
    select 1 from pg_catalog.pg_namespace n
    cross join lateral pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) a
    where n.nspname = 'private' and (a.grantee = 0 or a.grantee in (
      select oid from pg_catalog.pg_roles where rolname = any(app_roles)
    ))
  ) or exists (
    select 1 from pg_catalog.pg_class c cross join lateral pg_catalog.aclexplode(c.relacl) a
    where c.oid in ('private.attendance_security_control'::regclass,
      'private.attendance_context_version_seq'::regclass) and a.grantee <> c.relowner
  ) then
    raise exception 'Unexpected direct attendance boundary grant';
  end if;

  -- Effective privileges include inheritance. Separately check identities reachable
  -- by SET ROLE. PG15 uses membership; PG16+ follows each edge's SET option.
  -- PostgREST's expected role switch is allowed, and its target roles are checked
  -- independently as roots. It may not bypass restrictions via custom roles.
  for role_path in
    select root.rolname as origin, target.oid, target.rolname, target.rolsuper, target.rolcreaterole
    from pg_catalog.pg_roles root cross join pg_catalog.pg_roles target
    where root.rolname = any(app_roles) and (target.oid = root.oid or
      case when server_version >= 160000 then pg_catalog.pg_has_role(root.oid, target.oid, 'SET')
      else pg_catalog.pg_has_role(root.oid, target.oid, 'MEMBER') end)
  loop
    app_role := role_path.oid;
    if role_path.origin <> role_path.rolname and role_path.rolname = any(app_roles) then
      if role_path.origin = 'authenticator' then
        continue;
      end if;
      raise exception 'Unexpected attendance application role assumption: % -> %', role_path.origin, role_path.rolname;
    end if;

    if role_path.rolsuper or role_path.rolcreaterole
      or (hosted_creator and pg_catalog.pg_has_role(app_role, creator_role, 'MEMBER WITH ADMIN OPTION'))
      or pg_catalog.has_schema_privilege(app_role, 'private', 'USAGE,CREATE')
      or pg_catalog.has_function_privilege(app_role, 'public.attendance_close_overdue(uuid)', 'EXECUTE')
      or exists (select 1 from unnest(private_helpers) helper(oid)
        where pg_catalog.has_function_privilege(app_role, helper.oid, 'EXECUTE'))
      or exists (select 1 from unnest(read_rpcs) rpc(oid)
        where pg_catalog.has_function_privilege(app_role, rpc.oid, 'EXECUTE')
          is distinct from (app_role = 'authenticated'::regrole))
      or pg_catalog.has_sequence_privilege(app_role, 'private.attendance_context_version_seq', 'USAGE,SELECT,UPDATE') then
      raise exception 'Unexpected effective attendance boundary privilege for %', app_role::regrole;
    end if;

    -- Ownership can restore rights even after an ACL revoke. Check owner authority
    -- and ADMIN membership over owners, in addition to current object privileges.
    if exists (
      select 1 from (
        select nspowner as owner from pg_catalog.pg_namespace where nspname = 'private'
        union select relowner from pg_catalog.pg_class where oid = any(attendance_tables::oid[])
          or oid = 'private.attendance_context_version_seq'::regclass
        union select proowner from pg_catalog.pg_proc where oid = any(private_helpers::oid[])
          or oid = any(read_rpcs::oid[]) or oid = 'public.attendance_close_overdue(uuid)'::regprocedure
      ) owners
      where pg_catalog.pg_has_role(app_role, owners.owner, 'USAGE')
        or pg_catalog.pg_has_role(app_role, owners.owner, 'MEMBER WITH ADMIN OPTION')
        or exists (select 1 from pg_catalog.pg_auth_members m
          where m.roleid = owners.owner and m.member = app_role and m.admin_option)
    ) then
      raise exception 'Unexpected attendance owner authority for %', app_role::regrole;
    end if;

    -- Check effective table and column privileges even without schema USAGE.
    foreach attendance_table in array attendance_tables
    loop
      if pg_catalog.has_table_privilege(app_role, attendance_table, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or pg_catalog.has_any_column_privilege(app_role, attendance_table, 'INSERT,UPDATE,REFERENCES')
        or case when server_version >= 170000
          then pg_catalog.has_table_privilege(app_role, attendance_table, 'MAINTAIN') else false end
        or ((app_role <> 'authenticated'::regrole or attendance_table <> 'public.attendance_sessions'::regclass)
          and pg_catalog.has_any_column_privilege(app_role, attendance_table, 'SELECT')) then
        raise exception 'Unexpected effective attendance table privilege for % on %',
          app_role::regrole, attendance_table;
      end if;
    end loop;
  end loop;

  if (select count(*) from pg_catalog.pg_class
    where oid = any(attendance_tables::oid[]) and relrowsecurity and not relforcerowsecurity
  ) <> cardinality(attendance_tables) then
    raise exception 'Expected enabled, unforced RLS on all nine attendance tables';
  end if;

  if not pg_catalog.has_function_privilege('authenticated', 'public.attendance_read_requests(timestamptz,integer)', 'EXECUTE')
    or not pg_catalog.has_function_privilege('authenticated', 'public.attendance_read_session_audit(uuid)', 'EXECUTE')
    or not pg_catalog.has_table_privilege('authenticated', 'public.attendance_sessions', 'SELECT') then
    raise exception 'Authenticated attendance read contract changed';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_class where oid = 'private.attendance_security_control'::regclass
      and relowner = boundary_owner and relrowsecurity
  ) or exists (
    select 1 from pg_catalog.pg_policy where polrelid = 'private.attendance_security_control'::regclass
  ) or not exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_sequence s on s.seqrelid = c.oid
    where c.oid = 'private.attendance_context_version_seq'::regclass and c.relowner = boundary_owner
      and s.seqtypid = 'bigint'::regtype and s.seqmin = 1 and s.seqincrement = 1 and s.seqcache = 1 and not s.seqcycle
  ) or (
    select count(*) from pg_catalog.pg_proc
    where proowner = boundary_owner and oid = any(array[
      'private.attendance_version_context_row()'::regprocedure,
      'private.attendance_protect_challenge()'::regprocedure,
      'private.attendance_advance_policy_epoch()'::regprocedure
    ]::oid[])
        and proconfig = array['search_path=pg_catalog, pg_temp']
        and prosecdef = (oid <> 'private.attendance_protect_challenge()'::regprocedure)
  ) <> 3 then
    raise exception 'Attendance boundary ownership, RLS, or sequence configuration is invalid';
  end if;

  for context_table in select unnest(array[
    'public.profiles'::regclass, 'public.employees'::regclass, 'public.branches'::regclass,
    'public.branch_assignments'::regclass, 'public.work_schedules'::regclass
  ])
  loop
    if not exists (
      select 1 from pg_catalog.pg_attribute
      where attrelid = context_table and attname = 'attendance_context_version'
        and atttypid = 'bigint'::regtype and attnotnull and not atthasdef and not attisdropped
    ) or not exists (
      select 1 from pg_catalog.pg_trigger
      where tgrelid = context_table and tgname = 'attendance_version_context'
        and tgfoid = 'private.attendance_version_context_row()'::regprocedure and tgenabled = 'O'
        and tgtype = 23 -- row (1), before (2), insert (4), update (16)
    ) then
      raise exception 'Attendance context version configuration missing on %', context_table;
    end if;
  end loop;

  if (
    select count(*) from pg_catalog.pg_constraint
    where contype = 'c' and convalidated and (conrelid, conname) in (
      ('private.attendance_challenges'::regclass, 'attendance_challenge_protocol_nonce'),
      ('private.attendance_security_control'::regclass, 'attendance_activation_hard_disabled'),
      ('private.attendance_trusted_verifiers'::regclass, 'attendance_verifier_hard_disabled')
    )
  ) <> 3 or not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'private.attendance_challenges'::regclass and tgname = 'attendance_challenge_history'
      and tgfoid = 'private.attendance_protect_challenge()'::regprocedure and tgenabled = 'O' and tgtype = 27
  ) or not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'private.attendance_policy_versions'::regclass and tgname = 'attendance_policy_publication'
      and tgfoid = 'private.attendance_advance_policy_epoch()'::regprocedure and tgenabled = 'O' and tgtype = 6
  ) then
    raise exception 'Attendance protocol or hard-disable protection is incomplete';
  end if;

  perform pg_catalog.set_config('search_path', original_search_path, true);
  perform pg_catalog.set_config('lock_timeout', original_lock_timeout, true);
end;
$boundary$;
