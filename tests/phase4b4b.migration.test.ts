import { readFileSync } from 'node:fs';

const path = 'docs/archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql';
const migration = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

describe('Phase 4B.4B source contract (no database execution)', () => {
  it('performs cutover, DDL and catalog checks within one bounded SQL statement', () => {
    expect(migration).toMatch(/^--[^]*\ndo \$boundary\$\ndeclare[^]*\nend;\n\$boundary\$;\s*$/);
    expect(migration.match(/\$boundary\$/g)).toHaveLength(2);
    expect(migration).toContain("set_config('lock_timeout', '3s', true)");
    expect(migration).not.toMatch(/^\s*(?:commit|rollback|start transaction|begin)\s*;/im);
    expect(migration).toContain('drop function public.attendance_submit(uuid, uuid, uuid, text, bytea, bytea) restrict;');
    expect(migration).toMatch(/revoke all on function public\.attendance_close_overdue\(uuid\)\s+from public, anon, authenticated, service_role;/);
    expect(migration).not.toMatch(/\bcascade\b|create\s+(?:or replace\s+)?function\s+public\./i);
    expect(migration).not.toMatch(/(?:create\s+(?:or replace\s+)?function\s+\w+\.)attendance_(?:issue|finalize|provider_intake)|grant execute/i);
  });

  it.each([
    ['profiles', 'new.id, new.role'],
    ['employees', 'new.user_id, new.is_active, new.start_date'],
    ['branches', 'new.id, new.is_active, new.latitude, new.longitude, new.attendance_radius_m,\n            new.wifi_verification_enabled, new.wifi_public_ipv4'],
    ['branch_assignments', 'new.id, new.user_id, new.branch_id, new.assigned_at, new.ended_at'],
    ['work_schedules', 'new.id, new.employee_id, new.branch_id, new.shift_id, new.work_date,\n            new.status, new.scheduled_start_at, new.scheduled_end_at'],
  ])('versions security fields on %s and ignores caller-supplied tokens', (table, fields) => {
    expect(migration).toContain(`alter table public.${table} alter column attendance_context_version drop default;`);
    expect(migration).toContain(`before insert or update on public.${table}`);
    const start = migration.indexOf(`when '${table}' then`);
    const clause = migration.slice(start, migration.indexOf(';', start));
    expect(clause).toContain(`changed := (${fields})`);
    expect(clause).toContain('is distinct from');
    expect(clause).not.toMatch(/updated_at|full_name|snapshot|note/);
    expect(migration).toContain('new.attendance_context_version := old.attendance_context_version');
  });

  it('preserves V1 digests and locks down V2, consumption, activation, and verifier status', () => {
    expect(migration).toContain('add column protocol_version smallint not null default 1');
    expect(migration).toContain('alter column protocol_version drop default');
    expect(migration).toContain('protocol_version = 1 and nonce_digest is not null and octet_length(nonce_digest) = 32');
    expect(migration).toContain('protocol_version = 2 and nonce_digest is null');
    expect(migration).toContain('old.consumed_at is null and new.consumed_at is not null');
    expect(migration).toContain('before update or delete on private.attendance_challenges');
    expect(migration).toContain('check (not activation_enabled)');
    expect(migration).toContain('check (not enabled)');
    expect(migration).not.toMatch(/insert into private\.attendance_trusted_verifiers|update private\.attendance_challenges/);
    expect(migration).toContain('before insert on private.attendance_policy_versions');
    expect(migration).toContain('for each statement execute function private.attendance_advance_policy_epoch()');
  });

  it('asserts role, owner, RLS, sequence, and effective access in the migration transaction', () => {
    expect(migration).toContain('nologin noinherit nobypassrls nocreaterole nocreatedb noreplication nosuperuser');
    expect(migration).toContain('as bigint minvalue 1 start with 1 no cycle cache 1');
    expect(migration).toContain('revoke create on schema private from attendance_boundary_owner');
    expect(migration).toContain('revoke attendance_boundary_owner from current_user');
    expect(migration).toContain('where roleid = boundary_owner or member = boundary_owner');
    expect(migration).toContain('alter table private.attendance_security_control enable row level security');
    expect(migration).toContain('has_any_column_privilege');
    expect(migration).toContain('Unexpected attendance function or overload');
    expect(migration).toContain("'authenticated', 'public.attendance_read_requests(timestamptz,integer)', 'EXECUTE'");
    expect(migration.match(/\bexecute\s+(?:format|\$|')/gi)).toHaveLength(2);
    for (const [, body] of migration.matchAll(/returns trigger[^]*?as \$\$([^]*?)\$\$;/gi)) {
      expect(body).not.toMatch(/\bexecute\b/i);
    }
  });

  it('gates PG15 and PG17 principals and distinguishes bootstrap and temporary grants', () => {
    expect(migration).toContain("server_version between 170000 and 179999");
    expect(migration).toContain("rolname = 'postgres' and not rolsuper and rolcreaterole and rolcanlogin");
    expect(migration).toContain("session_user <> 'cli_login_postgres'");
    expect(migration).toMatch(/m\.member = login\.oid and m\.roleid = creator_role\) = 1/);
    expect(migration).toContain('m.roleid = creator_role and m.grantor = 10');
    expect(migration).toMatch(/not \(login\.rolsuper or login\.rolinherit or login\.rolcreaterole\s+or login\.rolcreatedb or login\.rolreplication or login\.rolbypassrls\)/);
    expect(migration).not.toContain('supabase_read_only_user');
    expect(migration).toContain("m.set_option and not m.inherit_option and not m.admin_option");
    expect(migration).toContain("current_setting('createrole_self_grant', true) is distinct from ''");
    expect(migration).toContain('where oid = 10 and rolsuper and oid <> creator_role');
    expect(migration).toContain('server_version between 150000 and 159999 and session_user = current_user');
    expect(migration).toContain('Phase 4A disposable native PostgreSQL fixture only');
    expect(migration).toContain('m.member = creator_role and m.grantor = 10');
    expect(migration).toContain('m.admin_option and not m.inherit_option and not m.set_option');
    expect(migration).toContain('with admin false, inherit false, set true granted by current_user');
    expect(migration).toContain('from current_user granted by current_user restrict');
    expect(migration).toContain('where m.roleid = boundary_owner and to_jsonb(m) = bootstrap_membership');
    expect(migration).toContain('<> case when hosted_creator then 1 else 0 end');
    expect(migration).toContain("refobjid = boundary_owner and deptype = 'o') <> 5");
    expect(migration).toContain("pg_catalog.has_any_column_privilege(boundary_owner");
    expect(migration).toContain("pg_catalog.pg_has_role(app_role, creator_role, 'MEMBER WITH ADMIN OPTION')");
  });

  it('prepares separately guarded PG17 creator, CLI, drift, and rollback checks', () => {
    const fixture = readFileSync('tests/sql/phase4b4b.ownership.pg17.rollback.sql', 'utf8');
    for (const marker of ['phase4b4b.pg17.target.sql', 'phase4a.fresh.sql', 'do $prerequisites$',
      'set session authorization cli_login_postgres;', 'set role postgres;',
      'Unexpected final attendance boundary membership', 'Unexpected attendance function or overload',
      'exactly five objects transferred', 'v_schedule_version_after <= v_schedule_version_before',
      "v_schedule_state is distinct from 'CANCELLED'", 'from public.work_schedules as s where s.id = v_schedule_id',
      'v_branch_version_after <= v_branch_version_before', 'returning b.attendance_context_version into strict v_branch_version_after',
      "c.context_epoch from private.attendance_security_control as c where c.singleton) > :'before_publish'::bigint",
      'attendance_policy_versions_pkey', 'failed duplicate policy publication did not persist an epoch change',
      'positive_direct_postgres', 'positive_cli_postgres', 'cli_incorrect_grantor', 'cli_duplicate_grantor',
      'unsupported_cli_login', 'cli_excess_attributes', 'unexpected_outgoing', 'retained_create',
      'scoped_bootstrap_grantor', 'scoped_bootstrap_admin', 'b.memberships = array', 'b.ownership = array']) {
      expect(fixture).toContain(marker);
    }
    expect(fixture.indexOf('do $prerequisites$')).toBeLessThan(fixture.indexOf('create event trigger'));
    expect(fixture.indexOf('create event trigger')).toBeLessThan(fixture.indexOf('disabled_attendance_boundary.sql'));
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true);
  });

  it('guards PG17 fixture preparation and includes only the nine original migrations', () => {
    const target = readFileSync('tests/sql/phase4b4b.pg17.target.sql', 'utf8');
    const preparation = readFileSync('tests/sql/phase4b4b.pg17.prepare.sql', 'utf8');
    for (const marker of ["rolname = 'postgres' and rolcreaterole and rolcanlogin and not rolsuper",
      "inet_server_addr() = '127.0.0.1'::inet", "inet_client_addr() = '127.0.0.1'::inet",
      'between 170000 and 179999', ":'phase4b4b_disposable' = 'YES'", ":'phase4b4b_database' = current_database()",
      "current_user <> 'postgres'", 'oid = 10 and rolsuper', 'Phase 4B.4B disposable native PostgreSQL 17 fixture only']) {
      expect(target).toContain(marker);
    }
    expect(preparation.indexOf('\\ir phase4b4b.pg17.target.sql')).toBeLessThan(preparation.indexOf('create role'));
    expect(preparation.indexOf('set session authorization postgres;')).toBeLessThan(preparation.indexOf('create schema auth;'));
    expect(Array.from(preparation.matchAll(/^\\ir \.\.\/\.\.\/supabase\/migrations\/(\d+)_/gm), match => match[1])).toEqual([
      '202611300001', '202612010001', '202612010002', '202612010003', '202612010004', '202612010005',
      '202612020001', '202612020002', '202612040001',
    ]);
  });

  it('prepares guarded native tests for dependency and catalog assertion failures', () => {
    const fixture = readFileSync('tests/sql/phase4b4b.boundary.rollback.sql', 'utf8');
    expect(fixture).toContain('phase4a.target.sql');
    expect(fixture).toContain(":'boundary_failure' = '2BP01'");
    expect(fixture).toContain(":'boundary_failure' = 'P0001'");
    expect(fixture.trimEnd().endsWith('rollback;')).toBe(true);
  });

  it('checks effective table and column ACLs on the exact nine attendance tables', () => {
    const targets = migration.slice(migration.indexOf('attendance_tables := array['), migration.indexOf('private_helpers :='));
    const start = migration.indexOf('foreach attendance_table in array attendance_tables');
    const acl = migration.slice(start, migration.indexOf('end loop;', start));
    expect(targets.match(/'[a-z_.]+'::regclass/g)).toEqual([
      "'public.attendance_sessions'::regclass",
      "'private.attendance_policy_versions'::regclass",
      "'private.attendance_requests'::regclass",
      "'private.attendance_challenges'::regclass",
      "'private.attendance_trusted_verifiers'::regclass",
      "'private.attendance_provider_transactions'::regclass",
      "'private.attendance_verification_results'::regclass",
      "'private.attendance_session_audit'::regclass",
      "'private.attendance_security_control'::regclass",
    ]);
    expect(acl).toContain("'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'");
    expect(acl).toContain("has_any_column_privilege(app_role, attendance_table, 'INSERT,UPDATE,REFERENCES')");
    expect(acl).toContain("app_role <> 'authenticated'::regrole or attendance_table <> 'public.attendance_sessions'::regclass");
    expect(acl).toContain("has_any_column_privilege(app_role, attendance_table, 'SELECT')");
    expect(acl).toMatch(/case when server_version >= 170000\s+then pg_catalog\.has_table_privilege\(app_role, attendance_table, 'MAINTAIN'\) else false end/);
    expect(migration).toContain('where oid = any(attendance_tables::oid[]) and relrowsecurity and not relforcerowsecurity');
  });

  it('checks private schema, helper and read ACLs under inherited and assumed roles', () => {
    expect(migration).toContain("has_schema_privilege(app_role, 'private', 'USAGE,CREATE')");
    expect(migration).toContain("n.nspname = 'private' and (a.grantee = 0");
    expect(migration).toContain("has_function_privilege(app_role, helper.oid, 'EXECUTE')");
    expect(migration).toMatch(/has_function_privilege\(app_role, rpc\.oid, 'EXECUTE'\)\s+is distinct from \(app_role = 'authenticated'::regrole\)/);
    expect(migration).toMatch(/server_version >= 160000 then pg_catalog\.pg_has_role\(root\.oid, target\.oid, 'SET'\)\s+else pg_catalog\.pg_has_role\(root\.oid, target\.oid, 'MEMBER'\)/);
    expect(migration).toContain("pg_has_role(app_role, owners.owner, 'USAGE')");
    expect(migration).toContain('m.member = app_role and m.admin_option');
  });

  it('prepares explicit native denial and cross-schema drift cases', () => {
    const fixture = readFileSync('tests/sql/phase4b4b.boundary.rollback.sql', 'utf8');
    expect(fixture).toContain('boundary_fixture_other.attendance_fixture_unexpected()');
    expect(fixture).toContain('grant select (transaction_ref) on private.attendance_provider_transactions to service_role');
    expect(fixture).toContain('column-level ACL drift aborts the migration atomically');
    expect(fixture).toContain(":'boundary_message' = 'Unexpected attendance function or overload'");
    expect(fixture).toContain(":'boundary_message' = 'Unexpected effective attendance table privilege for service_role on private.attendance_provider_transactions'");
    expect(fixture).not.toMatch(/exception when (?:insufficient_privilege|check_violation|unique_violation) then null;/i);
    for (const field of ['ID', 'request binding', 'policy binding', 'context digest', 'protocol version']) {
      expect(fixture).toContain(`Initial consumption allowed a change to ${field}`);
    }
    for (const table of ['attendance_policy_versions', 'attendance_verification_results', 'attendance_provider_transactions']) {
      expect(fixture).toContain(`permission denied for table ${table}`);
    }
    expect(fixture).toContain('authenticated request read runs and excludes pending rows');
    expect(fixture).toContain('Forbidden audit read succeeded');
  });

  it('ships a read-only hosted inventory with ownership and callable-path metadata', () => {
    const preflight = readFileSync('tests/sql/phase4b4b.hosted.preflight.read-only.sql', 'utf8');
    expect(preflight).toContain('begin transaction read only;');
    expect(preflight.trimEnd().endsWith('rollback;')).toBe(true);
    expect(preflight).toContain('pg_auth_members');
    expect(preflight).toContain('bootstrap_oid');
    expect(preflight).toContain('creator_self_grant_is_empty');
    expect(preflight).toContain('can_administer_creator');
    expect(preflight).toContain('full_version');
    expect(preflight).toContain('phase3_work_schedule_cancel');
    expect(preflight).toContain('pg_default_acl');
    expect(preflight).toContain('pg_depend');
    expect(preflight).toContain('effective_app_callers');
    expect(preflight).toContain("to_regclass('cron.job')");
    expect(preflight).toContain('inconsistent_consumption');
    const attributes = preflight.match(/select rolname, ([\w,\s]+)\s+from pg_roles where rolname in \(([^)]+)\) order by rolname;/);
    expect(attributes?.[1].trim().split(/,\s*/)).toEqual([
      'rolsuper', 'rolcreaterole', 'rolcanlogin', 'rolinherit', 'rolbypassrls', 'rolcreatedb', 'rolreplication',
    ]);
    expect(attributes?.[2]).toContain("'cli_login_postgres'");
    expect(preflight).not.toMatch(/^\s*(?:insert|update|delete|create|alter|drop|grant|revoke|commit)\b/im);
    expect(preflight).not.toContain('pg_get_functiondef(');
  });

  it('captures bounded operational metadata without exposing query text or clients', () => {
    const preflight = readFileSync('tests/sql/phase4b4b.hosted.preflight.read-only.sql', 'utf8');
    expect(preflight.indexOf('as original_lock_timeout')).toBeLessThan(preflight.indexOf('set local lock_timeout'));
    expect(preflight).toContain('as preflight_local_statement_timeout');
    for (const field of ['pg_table_size', 'pg_total_relation_size', 'pg_locks', 'pg_blocking_pids', 'transaction_age', 'wait_event']) {
      expect(preflight).toContain(field);
    }
    for (const table of ['profiles', 'employees', 'branches', 'branch_assignments', 'work_schedules']) {
      expect(preflight).toMatch(new RegExp(`count\\(\\*\\)(?: as rows)? from public\\.${table}\\b`));
    }
    expect(preflight).not.toMatch(/\b(?:a\.query|client_addr|client_hostname|query_to_xml)\b/);
  });
});
