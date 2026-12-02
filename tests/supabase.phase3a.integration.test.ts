import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const describeLive = process.env.PHASE3A_RUN_LIVE === 'YES' ? describe : describe.skip;
const env = (name: string) => process.env[name] ?? '';
const fixture = (name: string) => env('PHASE3A_' + name);
const url = env('EXPO_PUBLIC_SUPABASE_URL');
const key = env('EXPO_PUBLIC_SUPABASE_KEY');
const marker = fixture('FIXTURE_MARKER');
const branchA = fixture('BRANCH_A_ID');
const branchB = fixture('BRANCH_B_ID');
const uidA = fixture('EMPLOYEE_A_UID');
const uidB = fixture('EMPLOYEE_B_UID');
const managerUid = fixture('MANAGER_A_UID');
const vnDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const today = vnDay.format(new Date());
const day = (offset: number) => new Date(Date.parse(today + 'T00:00:00Z') + offset * 86_400_000).toISOString().slice(0, 10);

const newClient = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

function ok<T>(response: { data: T; error: { code?: string; message: string } | null }): NonNullable<T> {
  if (response.error) throw new Error(`Unexpected RPC/query error ${response.error.code ?? ''}: ${response.error.message}`);
  return response.data as NonNullable<T>;
}

function denied(response: { error: { code?: string } | null }, code = '42501') {
  expect(response.error?.code).toBe(code);
}

describeLive('Phase 3A live integration', () => {
  let admin: SupabaseClient;
  let manager: SupabaseClient;
  let employeeA: SupabaseClient;
  let employeeB: SupabaseClient;
  let dayShift: string;
  let adjacentShift: string;
  let nightShift: string;
  let branchBShift: string;

  async function signIn(label: string, role: string) {
    const client = newClient();
    const signIn = await client.auth.signInWithPassword({ email: fixture(label + '_EMAIL'), password: fixture(label + '_PASSWORD') });
    expect(signIn.error).toBeNull();
    const uid = fixture(label + '_UID');
    expect(signIn.data.user?.id).toBe(uid);
    expect(ok(await client.from('profiles').select('id,role').eq('id', uid).single())).toEqual({ id: uid, role });
    return client;
  }

  function shiftArgs(branch: string, code: string, start = '06:00', end = '12:00', pause = 15) {
    return {
      requested_branch_id: branch, requested_code: `${marker}-${code}`, requested_name: code,
      requested_start_time: start, requested_end_time: end, requested_break_minutes: pause,
    };
  }

  function scheduleArgs(offset: number, employee = uidA, branch = branchA, shift = dayShift) {
    return {
      requested_employee_id: employee, requested_branch_id: branch, requested_shift_id: shift,
      requested_work_date: day(offset), requested_note: 'Fixture',
    };
  }

  async function createSchedule(offset: number, employee = uidA, branch = branchA, shift = dayShift): Promise<string> {
    return ok(await admin.rpc('phase3_work_schedule_create', scheduleArgs(offset, employee, branch, shift)));
  }

  function setShift(id: string, active: boolean) {
    return admin.rpc('phase3_shift_set_active', { requested_shift_id: id, requested_is_active: active });
  }

  function setEmployee(id: string, active: boolean) {
    return admin.rpc('admin_update_employee_record', {
      requested_user_id: id, requested_full_name: marker, requested_phone: null,
      requested_employment_type: 'FULL_TIME', requested_start_date: day(0), requested_is_active: active,
    });
  }

  function transfer(id: string, branch: string) {
    return admin.rpc('admin_assign_user_to_branch', { requested_user_id: id, requested_branch_id: branch });
  }

  function cancel(id: string, client = admin, reason = 'Fixture cancellation') {
    return client.rpc('phase3_work_schedule_cancel', { requested_schedule_id: id, requested_cancel_reason: reason });
  }

  async function getSchedule(id: string) {
    return ok(await admin.from('work_schedules').select('*').eq('id', id).single());
  }

  async function countA() {
    const result = await admin.from('work_schedules').select('id', { count: 'exact', head: true })
      .eq('employee_id', uidA).eq('branch_id', branchA);
    expect(result.error).toBeNull();
    expect(result.count).not.toBeNull();
    return result.count;
  }

  async function validity(id: string, client = admin) {
    const response = await client.rpc('phase3_list_schedule_validity').eq('schedule_id', id).maybeSingle();
    expect(response.error).toBeNull();
    return response.data ?? undefined;
  }

  beforeAll(async () => {
    expect(url).toMatch(/^https:\/\/bxsnyhzcewnzkpcvumlo\.supabase\.co\/?$/);
    expect(marker).toMatch(/^P3A-[0-9A-F]{12}$/);
    expect(new Set([branchA, branchB, managerUid, uidA, uidB]).size).toBe(5);
    for (const id of [branchA, branchB, managerUid, uidA, uidB]) expect(id).toMatch(/^[\da-f-]{36}$/i);
    [admin, manager, employeeA, employeeB] = await Promise.all([
      signIn('ADMIN', 'ADMIN'), signIn('MANAGER_A', 'MANAGER'),
      signIn('EMPLOYEE_A', 'EMPLOYEE'), signIn('EMPLOYEE_B', 'EMPLOYEE'),
    ]);
    const branches = ok(await admin.from('branches').select('id,branch_code').in('id', [branchA, branchB]));
    expect(branches).toHaveLength(2);
    expect(branches).toEqual(expect.arrayContaining([
      { id: branchA, branch_code: marker + '-A' }, { id: branchB, branch_code: marker + '-B' },
    ]));
    const users = ok(await admin.from('employees').select('user_id,employee_code').in('user_id', [managerUid, uidA, uidB]));
    expect(users).toHaveLength(3);
    expect(users).toEqual(expect.arrayContaining([
      { user_id: managerUid, employee_code: marker + '-MANAGER_A' },
      { user_id: uidA, employee_code: marker + '-EMPLOYEE_A' },
      { user_id: uidB, employee_code: marker + '-EMPLOYEE_B' },
    ]));
    dayShift = ok(await admin.rpc('phase3_shift_create', shiftArgs(branchA, 'DAY')));
    adjacentShift = ok(await admin.rpc('phase3_shift_create', shiftArgs(branchA, 'NEXT', '12:00', '18:00')));
    nightShift = ok(await admin.rpc('phase3_shift_create', shiftArgs(branchA, 'NIGHT', '22:00', '04:00')));
    branchBShift = ok(await admin.rpc('phase3_shift_create', shiftArgs(branchB, 'DAY')));
  }, 45_000);

  test('validates shift code, clock times and break and persists activation changes', async () => {
    const id = ok(await manager.rpc('phase3_shift_create', shiftArgs(branchA, 'EDIT')));
    denied(await admin.rpc('phase3_shift_create', shiftArgs(branchA, 'edit')), '23505');
    for (const args of [
      shiftArgs(branchA, 'EQUAL', '06:00', '06:00'),
      shiftArgs(branchA, 'MIDNIGHT', '18:00', '24:00'),
      shiftArgs(branchA, 'BREAK', '06:00', '07:00', 60),
      shiftArgs(branchA, 'NEGATIVE', '06:00', '07:00', -1),
    ]) denied(await admin.rpc('phase3_shift_create', args), '23514');
    const { requested_branch_id: _, ...edit } = shiftArgs(branchA, 'UPDATED', '07:00', '13:00', 20);
    ok(await manager.rpc('phase3_shift_update', { ...edit, requested_shift_id: id }));
    ok(await setShift(id, false));
    expect(ok(await admin.from('shifts').select('is_active').eq('id', id).single()).is_active).toBe(false);
    ok(await setShift(id, true));
    expect(ok(await admin.from('shifts').select('code,start_time,end_time,break_minutes,is_active,created_by,updated_by').eq('id', id).single()))
      .toEqual({ code: marker + '-UPDATED', start_time: '07:00:00', end_time: '13:00:00', break_minutes: 20,
        is_active: true, created_by: managerUid, updated_by: fixture('ADMIN_UID') });
  }, 30_000);

  test('preserves overnight times, permits adjacent shifts and reuses a cancelled interval', async () => {
    const night = await createSchedule(5, uidA, branchA, nightShift);
    const nightRow = await getSchedule(night);
    expect(Date.parse(nightRow.scheduled_start_at)).toBe(Date.parse(day(5) + 'T22:00:00+07:00'));
    expect(Date.parse(nightRow.scheduled_end_at)).toBe(Date.parse(day(6) + 'T04:00:00+07:00'));
    const first = await createSchedule(5);
    expect(await createSchedule(5, uidA, branchA, adjacentShift)).toBeTruthy();
    denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(5)), '23P01');
    denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(-1)), '22023');
    denied(await cancel(first, admin, 'x'.repeat(501)), '22023');
    ok(await cancel(first));
    const cancelled = await getSchedule(first);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelled_by: fixture('ADMIN_UID'), cancel_reason: 'Fixture cancellation' });
    expect(Date.parse(cancelled.cancelled_at)).toBeLessThan(Date.parse(cancelled.scheduled_start_at));
    expect(Date.parse(cancelled.updated_at)).toBeGreaterThanOrEqual(Date.parse(cancelled.cancelled_at));
    expect(await validity(first)).toBeUndefined();
    denied(await admin.rpc('phase3_work_schedule_update', { ...scheduleArgs(5), requested_schedule_id: first }), '22023');
    expect(await createSchedule(5)).toBeTruthy();
  }, 35_000);

  test('preserves stored 06:00-12:00 snapshots on note-only and employee-only updates', async () => {
    const shift = ok(await admin.rpc('phase3_shift_create', shiftArgs(branchA, 'SNAP')));
    const id = await createSchedule(8, uidA, branchA, shift);
    const snapshot = (row: Awaited<ReturnType<typeof getSchedule>>) => ({
      scheduled_start_at: row.scheduled_start_at, scheduled_end_at: row.scheduled_end_at,
      shift_code_snapshot: row.shift_code_snapshot, shift_name_snapshot: row.shift_name_snapshot,
      break_minutes_snapshot: row.break_minutes_snapshot,
    });
    const original = await getSchedule(id);
    const before = snapshot(original);
    expect(Date.parse(before.scheduled_start_at)).toBe(Date.parse(day(8) + 'T06:00:00+07:00'));
    expect(Date.parse(before.scheduled_end_at)).toBe(Date.parse(day(8) + 'T12:00:00+07:00'));
    const { requested_branch_id: _, ...edit } = shiftArgs(branchA, 'SNAP2', '07:00', '13:00', 30);
    ok(await admin.rpc('phase3_shift_update', { ...edit, requested_shift_id: shift }));
    expect(snapshot(await getSchedule(id))).toEqual(before);
    const args = { ...scheduleArgs(8, uidA, branchA, shift), requested_schedule_id: id, requested_note: 'Edited note' };
    ok(await manager.rpc('phase3_work_schedule_update', args));
    const edited = await getSchedule(id);
    expect(edited).toMatchObject({ note: 'Edited note', created_by: original.created_by, created_at: original.created_at, updated_by: managerUid });
    expect(snapshot(edited)).toEqual(before);
    ok(await setShift(shift, false));
    ok(await manager.rpc('phase3_work_schedule_update', { ...args, requested_note: 'Inactive template edit' }));
    expect(snapshot(await getSchedule(id))).toEqual(before);
    expect(await validity(id)).toMatchObject({ is_currently_valid: true, validity_warning: null });
    ok(await admin.rpc('phase3_work_schedule_update', { ...args, requested_employee_id: managerUid }));
    expect(snapshot(await getSchedule(id))).toEqual(before);
    denied(await admin.rpc('phase3_work_schedule_update', { ...args, requested_employee_id: managerUid, requested_work_date: day(9) }), '23514');
    denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(9, uidA, branchA, shift)), '23514');
    ok(await setShift(shift, true));
    ok(await admin.rpc('phase3_work_schedule_update', { ...args, requested_employee_id: managerUid, requested_work_date: day(9) }));
    const rescheduled = await getSchedule(id);
    expect(rescheduled).toMatchObject({ employee_id: managerUid, break_minutes_snapshot: 30, shift_code_snapshot: marker + '-SNAP2' });
    expect(Date.parse(rescheduled.scheduled_start_at)).toBe(Date.parse(day(9) + 'T07:00:00+07:00'));
  }, 40_000);

  test('warns for employee, branch and assignment changes and rejects cross-branch overlap', async () => {
    const id = await createSchedule(12);
    ok(await setEmployee(uidA, false));
    try {
      expect(await validity(id)).toMatchObject({ validity_warning: 'EMPLOYEE_INACTIVE' });
      denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(13)), '23514');
      expect(await validity(id, employeeA)).toBeUndefined();
    } finally { ok(await setEmployee(uidA, true)); }
    ok(await admin.from('branches').update({ is_active: false }).eq('id', branchA).select('id').single());
    try {
      expect(await validity(id)).toMatchObject({ validity_warning: 'BRANCH_INACTIVE' });
      expect(await validity(id, manager)).toBeUndefined();
      denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(13)), '23514');
    } finally { ok(await admin.from('branches').update({ is_active: true }).eq('id', branchA).select('id').single()); }

    ok(await transfer(uidA, branchB));
    try {
      expect(await validity(id)).toMatchObject({ validity_warning: 'ASSIGNMENT_INVALID' });
      expect(await validity(id, employeeA)).toMatchObject({ validity_warning: 'ASSIGNMENT_INVALID' });
      denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(13)));
      denied(await admin.rpc('phase3_work_schedule_create', scheduleArgs(12, uidA, branchB, branchBShift)), '23P01');
      const assignment = ok(await admin.from('branch_assignments').select('assigned_at').eq('user_id', uidA).is('ended_at', null).single());
      expect(assignment.assigned_at).toBe(vnDay.format(new Date()));
      expect((await getSchedule(id)).status).toBe('SCHEDULED');
    } finally { ok(await transfer(uidA, branchA)); }
  }, 40_000);

  test('validates bulk JSON and rolls back after a later entry fails', async () => {
    const entry = (offset: number) => ({ employee_id: uidA, work_date: day(offset) });
    const batch = (entries: unknown) => admin.rpc('phase3_work_schedule_bulk_create', {
      requested_branch_id: branchA, requested_shift_id: dayShift, requested_entries: entries,
    });
    await createSchedule(22);
    const count = await countA();
    for (const malformed of [null, {}, [], [null], [{ ...entry(20), employee_id: null }], [{ ...entry(20), work_date: null }]]) {
      denied(await batch(malformed), '22023');
    }
    denied(await batch([{ ...entry(20), employee_id: 'invalid' }]), '22P02');
    denied(await admin.rpc('phase3_work_schedule_create', { ...scheduleArgs(20), requested_work_date: null }), '22023');
    denied(await batch([entry(20), entry(20)]), '23505');
    denied(await batch(Array.from({ length: 201 }, (_, index) => entry(index + 100))), '22023');
    const invalid = await batch([entry(20), { ...entry(21), note: 'x'.repeat(501) }]);
    denied(invalid, '23514');
    expect(invalid.error?.message).toBe('Scheduling target is inactive or entry data is invalid');
    expect(JSON.parse(invalid.error?.details ?? '')).toEqual(entry(21));
    const overlap = await batch([entry(22)]);
    denied(overlap, '23P01');
    expect(overlap.error?.message).toBe('Employee already has an overlapping schedule');
    expect(JSON.parse(overlap.error?.details ?? '')).toEqual(entry(22));
    expect(await countA()).toBe(count);
    expect(ok(await batch(Array.from({ length: 200 }, (_, index) => entry(index + 100))))).toBe(200);
    expect(await countA()).toBe(count! + 200);
  }, 45_000);

  test('enforces RLS, scope, RPC-only writes and server-owned audit fields', async () => {
    const within = ok(await manager.rpc('phase3_work_schedule_create', scheduleArgs(25))) as string;
    const outside = await createSchedule(25, uidB, branchB, branchBShift);
    for (const client of [manager, employeeA, employeeB]) {
      const rows = ok(await client.from('work_schedules').select('id').in('id', [within, outside]));
      expect(rows).toEqual([{ id: client === employeeB ? outside : within }]);
      if (client === employeeB) expect(await validity(within, client)).toBeUndefined();
      else expect(await validity(within, client)).toMatchObject({ is_currently_valid: true });
    }
    expect(ok(await manager.from('shifts').select('id').in('id', [dayShift, branchBShift]))).toEqual([{ id: dayShift }]);
    expect(ok(await employeeA.from('shifts').select('id').eq('id', dayShift))).toEqual([]);
    denied(await manager.rpc('phase3_shift_set_active', { requested_shift_id: branchBShift, requested_is_active: false }));
    denied(await manager.rpc('phase3_work_schedule_create', scheduleArgs(26, uidB, branchB, branchBShift)));
    const outsideResult = await cancel(outside, manager);
    const missingResult = await cancel(randomUUID(), manager);
    denied(outsideResult);
    expect(outsideResult.error?.message).toBe(missingResult.error?.message);
    denied(await manager.rpc('phase3_work_schedule_update', { ...scheduleArgs(26, uidB, branchB, branchBShift), requested_schedule_id: within }));
    denied(await employeeA.rpc('phase3_work_schedule_create', scheduleArgs(26)));
    const anonymous = newClient();
    denied(await anonymous.from('work_schedules').select('id').eq('id', within));
    denied(await anonymous.from('shifts').select('id').eq('id', dayShift));
    expect((await anonymous.rpc('phase3_work_schedule_create', scheduleArgs(26))).error).toBeTruthy();
    for (const client of [admin, manager, employeeA]) {
      denied(await client.from('shifts').insert({ branch_id: branchA, code: marker + '-SPOOF' }));
      denied(await client.from('work_schedules').update({ created_by: uidB }).eq('id', within));
      denied(await client.from('work_schedules').delete().eq('id', within));
    }
    expect((await getSchedule(within)).created_by).toBe(managerUid);
    ok(await setEmployee(managerUid, false));
    try {
      denied(await manager.rpc('phase3_shift_create', shiftArgs(branchA, 'DENIED')));
      denied(await cancel(within, manager));
      expect(ok(await manager.from('work_schedules').select('id').eq('id', within))).toEqual([]);
    } finally { ok(await setEmployee(managerUid, true)); }
  }, 45_000);

  test('rejects edits and cancellation after a fixture schedule starts', async () => {
    // Translate the planned instant to a Vietnam date and clock time.
    const plannedStart = Math.floor((Date.now() + 18_000) / 1_000) * 1_000;
    const localStart = new Date(plannedStart + 7 * 3_600_000).toISOString();
    const workDate = localStart.slice(0, 10);
    const startTime = localStart.slice(11, 19);
    const endTime = new Date(plannedStart + 8 * 3_600_000).toISOString().slice(11, 19);
    const shift = ok(await admin.rpc('phase3_shift_create', shiftArgs(branchA, 'STARTED', startTime, endTime)));
    const args = { ...scheduleArgs(0, uidA, branchA, shift), requested_work_date: workDate };
    const id = ok(await admin.rpc('phase3_work_schedule_create', args));
    const row = await getSchedule(id);
    expect(Date.parse(row.scheduled_start_at)).toBe(plannedStart);
    await new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, plannedStart + 1_000 - Date.now())));
    denied(await admin.rpc('phase3_work_schedule_update', { ...args, requested_schedule_id: id }), '22023');
    denied(await cancel(id), '22023');
    expect(await validity(id)).toBeUndefined();
    expect((await getSchedule(id)).status).toBe('SCHEDULED');
  }, 45_000);

  test('parallel overlapping creates commit exactly one row', async () => {
    const results = await Promise.all([
      admin.rpc('phase3_work_schedule_create', scheduleArgs(30)),
      manager.rpc('phase3_work_schedule_create', scheduleArgs(30)),
    ]);
    expect(results.filter(({ error }) => !error)).toHaveLength(1);
    expect(results.find(({ error }) => error)?.error?.code).toBe('23P01');
    const rows = ok(await admin.from('work_schedules').select('id,status').eq('employee_id', uidA).eq('work_date', day(30)));
    expect(rows).toEqual([{ id: results.find(({ error }) => !error)?.data, status: 'SCHEDULED' }]);
  }, 30_000);

  test('parallel update and cancel preserve terminal state and audit', async () => {
    const id = await createSchedule(31);
    const [edit, cancellation] = await Promise.all([
      manager.rpc('phase3_work_schedule_update', {
        ...scheduleArgs(31), requested_schedule_id: id, requested_note: 'Parallel edit',
      }),
      cancel(id),
    ]);
    ok(cancellation);
    if (edit.error) denied(edit, '22023');
    expect(await getSchedule(id)).toMatchObject({
      status: 'CANCELLED', note: edit.error ? 'Fixture' : 'Parallel edit', cancelled_by: fixture('ADMIN_UID'),
    });
  }, 30_000);

  test('parallel transfer and deactivation serialize with scoped mutations', async () => {
    const id = await createSchedule(32);
    try {
      const [move, schedule] = await Promise.all([
        transfer(uidA, branchB), manager.rpc('phase3_work_schedule_create', scheduleArgs(33)),
      ]);
      ok(move);
      if (schedule.error) denied(schedule);
      else expect(await validity(schedule.data)).toMatchObject({ validity_warning: 'ASSIGNMENT_INVALID' });
      const [reschedule, edit] = await Promise.all([
        admin.rpc('phase3_work_schedule_update', {
          ...scheduleArgs(32, uidA, branchB, branchBShift), requested_schedule_id: id,
        }),
        manager.rpc('phase3_work_schedule_update', {
          ...scheduleArgs(32), requested_schedule_id: id, requested_note: 'Before branch move',
        }),
      ]);
      ok(reschedule);
      if (edit.error) denied(edit);
      expect(await getSchedule(id)).toMatchObject({ branch_id: branchB, note: 'Fixture' });
      denied(await cancel(id, manager));
      const [deactivate, shift] = await Promise.all([
        setEmployee(managerUid, false), manager.rpc('phase3_shift_create', shiftArgs(branchA, 'RACE')),
      ]);
      ok(deactivate);
      if (shift.error) denied(shift);
      else expect(ok(await admin.from('shifts').select('created_by').eq('id', shift.data).single()).created_by).toBe(managerUid);
      denied(await manager.rpc('phase3_shift_create', shiftArgs(branchA, 'AFTER')));
    } finally {
      ok(await setEmployee(managerUid, true));
      ok(await transfer(uidA, branchA));
    }
  }, 45_000);
});
