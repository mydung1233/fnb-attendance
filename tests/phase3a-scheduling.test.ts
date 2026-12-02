import fs from 'node:fs';
import path from 'node:path';

const sql = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612020002_phase3_shift_scheduling.sql'), 'utf8');
const phase2 = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612010002_phase2_branch_employee_management.sql'), 'utf8');

function body(name: string) {
  const match = sql.match(new RegExp(String.raw`create or replace function public\.${name}\([^$]*?as \$\$([\s\S]*?)\$\$;`));
  expect(match).not.toBeNull();
  return match![1];
}

describe('Phase 3A scheduling SQL contracts', () => {
  test('keeps employee FK, composite shift FK, enum, and active half-open exclusion', () => {
    expect(sql).toMatch(/employee_id uuid not null references public\.employees\(user_id\)/);
    expect(sql).toMatch(/foreign key \(shift_id, branch_id\) references public\.shifts\(id, branch_id\)/);
    expect(sql).toMatch(/create type public\.work_schedule_status as enum \('SCHEDULED', 'CANCELLED'\)/);
    expect(sql).toMatch(/exclude using gist\s*\(\s*employee_id with =,\s*tstzrange\(scheduled_start_at, scheduled_end_at, '\[\)'\) with &&\s*\) where \(status = 'SCHEDULED'\)/);
  });

  test('recomputes timestamps and snapshots only for a different shift, branch, or day', () => {
    const update = body('phase3_work_schedule_update');
    expect(update).toMatch(/refresh_snapshot := \(current_record\.shift_id, current_record\.branch_id, current_record\.work_date\)\s+is distinct from \(requested_shift_id, requested_branch_id, requested_work_date\)/);
    expect(update).toMatch(/if refresh_snapshot or current_record\.employee_id is distinct from requested_employee_id then\s+perform public\.phase3_validate_schedule_target\([^;]+, refresh_snapshot\);/);
    expect(update).toMatch(/if refresh_snapshot then\s+select \* into current_record\.scheduled_start_at, current_record\.scheduled_end_at,[\s\S]+?from public\.phase3_schedule_times\([^;]+;\s+end if;/);
    expect(update.match(/phase3_schedule_times\(/g)).toHaveLength(1);
    expect(body('phase3_validate_schedule_target')).toMatch(/if require_active_shift and not exists \(select [^;]+is_active\) then/);
  });

  test('uses Vietnam business date on both sides of the UTC/Vietnam boundary', () => {
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });
    expect(localDate.format(new Date('2026-12-02T16:59:59Z'))).toBe('2026-12-02');
    expect(localDate.format(new Date('2026-12-02T17:00:00Z'))).toBe('2026-12-03');
    expect(localDate.format(new Date('2026-12-03T00:00:00Z'))).toBe('2026-12-03');
    for (const name of ['phase3_can_manage_branch', 'phase3_validate_schedule_target', 'phase3_list_schedule_validity']) {
      expect(body(name)).toMatch(/assignment\.assigned_at <= \(now\(\) at time zone 'Asia\/Ho_Chi_Minh'\)::date/);
    }
    expect(body('admin_assign_user_to_branch')).toMatch(/business_date := \(now\(\) at time zone 'Asia\/Ho_Chi_Minh'\)::date/);
    expect(sql).not.toMatch(/\bcurrent_date\b/i);
  });

  test('validity is scoped to upcoming SCHEDULED rows and three warning codes', () => {
    const validity = body('phase3_list_schedule_validity');
    expect(validity).toMatch(/where schedule\.status = 'SCHEDULED' and schedule\.scheduled_start_at > statement_timestamp\(\)/);
    expect(validity.match(/then '[A-Z_]+'/g)).toEqual([
      "then 'EMPLOYEE_INACTIVE'", "then 'BRANCH_INACTIVE'", "then 'ASSIGNMENT_INVALID'",
    ]);
    expect(validity).toMatch(/phase3_can_manage_branch\(schedule\.branch_id\)[\s\S]+schedule\.employee_id = auth\.uid\(\) and employee_record\.is_active/);
  });

  test('matches the Phase 2 employee lock and checks latest scoped rows before status', () => {
    expect(phase2).toMatch(/pg_advisory_xact_lock\(hashtextextended\(requested_user_id::text, 0\)\)/);
    expect(body('phase3_lock_mutation')).toMatch(/profiles[^;]+for share;[\s\S]+order by id[\s\S]+pg_advisory_xact_lock\(hashtextextended\(employee_id::text, 0\)\)[\s\S]+employees[^;]+order by user_id for share;\s+perform [^;]+branches[^;]+order by id for no key update;/);
    for (const op of ['update', 'cancel']) {
      expect(body('phase3_work_schedule_' + op)).toMatch(/phase3_lock_mutation\([^;]+;\s+select [^;]+ for update;\s+if not found or not public\.phase3_can_manage_branch\(current_record\.branch_id\)[\s\S]+?'42501'[\s\S]+?'40001'[\s\S]+?current_record\.status/);
      expect(body('phase3_work_schedule_' + op)).toMatch(/clock_timestamp\(\)/);
    }
  });

  test('bulk entry errors preserve SQLSTATE and expose only the submitted entry keys', () => {
    const handler = body('phase3_work_schedule_bulk_create').split('exception when others then')[1];
    expect(handler).toMatch(/errcode = sqlstate/);
    expect(handler).toMatch(/when '23P01' then 'Employee already has an overlapping schedule'/);
    expect(handler).toMatch(/detail = jsonb_build_object\(\s*'employee_id', entry_record\.employee_id,\s*'work_date', entry_record\.work_date\s*\)::text;/);
    expect(handler).not.toMatch(/sqlerrm|get stacked diagnostics/i);
  });

  test('rejects malformed and oversized batches before decoding typed records', () => {
    expect(body('phase3_work_schedule_bulk_create')).toMatch(/jsonb_typeof\(requested_entries\) is distinct from 'array'[\s\S]+?jsonb_array_length\(requested_entries\) = 0[\s\S]+?jsonb_array_length\(requested_entries\) > 200[\s\S]+?jsonb_array_elements[\s\S]+?jsonb_to_recordset/);
    expect(sql).toMatch(/cancelled_by uuid references public\.profiles\(id\) on delete restrict/);
    expect(sql).toMatch(/start_time < time '24:00' and end_time < time '24:00'/);
    expect(sql).toMatch(/revoke all on table public\.shifts, public\.work_schedules from public, anon, authenticated;\s+grant select on table public\.shifts, public\.work_schedules to authenticated;/);
  });
});
