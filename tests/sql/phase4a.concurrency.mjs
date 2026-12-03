import { spawn } from 'node:child_process';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

// A dedicated migrated database on local loopback is required. Fixtures commit
// so multiple connections can see them. Discard the database after the run.
if (process.env.PHASE4A_DISPOSABLE !== 'YES') throw Error('Set PHASE4A_DISPOSABLE=YES for a disposable local database');
const database = process.env.PHASE4A_CONFIRM_DATABASE ?? '';
assert.equal(process.env.PGDATABASE, database, 'Confirm the exact disposable PGDATABASE');
if (!/^phase4a_test_[a-z0-9_]+$/.test(database)) throw Error('Set PGDATABASE to a dedicated phase4a_test_* database');

const verifyTarget = '\\i tests/sql/phase4a.target.sql';
const fresh = '\\i tests/sql/phase4a.fresh.sql';

function connect() {
  const process = spawn('psql', ['-XqAt', '-h', '127.0.0.1', '-d', database, '-v', 'ON_ERROR_STOP=1',
    '-v', 'phase4a_disposable=YES', '-v', 'phase4a_database=' + database],
    { stdio: ['pipe', 'pipe', 'pipe'], env: { ...globalThis.process.env, PGHOSTADDR: '127.0.0.1' } });
  let buffer = '';
  let failure = '';
  process.stdout.on('data', (data) => { buffer += data; });
  process.stderr.on('data', (data) => { failure += data; });
  process.on('error', (error) => { failure += error.message; });
  process.stdin.on('error', (error) => { failure += error.message; });
  return {
    async run(sql) {
      const marker = randomUUID();
      process.stdin.write(sql + '\n\\echo ' + marker + '\n');
      for (let i = 0; i < 600; i++) {
        const end = buffer.indexOf(marker + '\n');
        const windowsEnd = buffer.indexOf(marker + '\r\n');
        const position = end >= 0 ? end : windowsEnd;
        if (position >= 0) {
          const result = buffer.slice(0, position).trim();
          buffer = buffer.slice(position + marker.length).trimStart();
          return result;
        }
        if (process.exitCode !== null || failure) throw Error(failure || 'psql closed unexpectedly');
        await sleep(25);
      }
      throw Error('Timed out waiting for psql statement');
    },
    close() { process.stdin.end(); },
  };
}

const observer = connect();
const admin = randomUUID();

async function issue(worker, schedule, action, shortExpiry = false) {
  const request = randomUUID();
  const secret = randomBytes(32).toString('hex');
  const digest = createHash('sha256').update(Buffer.from(secret, 'hex')).digest('hex');
  const query = (finalize) => `public.attendance_submit('${worker}','${request}','${schedule}','${action}',
    ${finalize ? "null,decode('" + secret + "','hex')" : "decode('" + digest + "','hex')"})`;
  const open = JSON.parse(await observer.run(`select ${query(false)};`));
  assert.equal(open.outcome, 'PENDING', JSON.stringify(open));
  const challenge = open.challenge_id;
  assert.match(challenge, /^[a-f0-9-]{36}$/);
  if (shortExpiry) {
    await observer.run(`update private.attendance_challenges set expires_at = clock_timestamp() + interval '10 seconds'
      where id = '${challenge}';`);
  } else {
    await observer.run(`
      insert into private.attendance_provider_transactions values ('${challenge}','local-lock-test','${challenge}');
      insert into private.attendance_verification_results(challenge_id,factor,verifier_id,verdict,verified_at,
        valid_until,gps_sample_at,gps_distance_m,gps_accuracy_m,provider_challenge_id)
      select c.id, v.factor, v.verifier_id, 'PASS', c.issued_at, c.issued_at + interval '60 seconds',
        case when v.factor = 'GPS' then c.issued_at end,
        case when v.factor = 'GPS' then 40 end, case when v.factor = 'GPS' then 20 end,
        case when v.factor in ('FACE_1_TO_1','LIVENESS') then c.id end
      from private.attendance_challenges c cross join private.attendance_trusted_verifiers v
      where c.id = '${challenge}' and v.verifier_id = 'local-lock-test';
    `);
  }
  return { request, challenge, query };
}

async function prepare(kind, attendanceFirst) {
  assert.equal(typeof attendanceFirst, 'boolean', 'fixture ordering is required');
  const [worker, branch, destination, shift, schedule, assignment] = Array.from({ length: 6 }, randomUUID);
  const action = ['overdue', 'two-out'].includes(kind) ? 'CHECK_OUT' : 'CHECK_IN';
  await observer.run(`
    insert into auth.users(id,email) values ('${worker}','${worker}@example.com');
    insert into public.employees(user_id,employee_code,employment_type,start_date)
      values ('${worker}', '${worker.slice(0, 24)}', 'FULL_TIME', current_date - 1);
    insert into public.branches(id,branch_code,name,latitude,longitude,wifi_public_ipv4,wifi_verification_enabled)
      values ('${branch}','${branch.slice(0, 24)}','Lock A',10,106,'8.8.8.8',true),
             ('${destination}','${destination.slice(0, 24)}','Lock B',10,106,'8.8.4.4',true);
    insert into public.branch_assignments(id,user_id,branch_id,assigned_at)
      values ('${assignment}','${worker}','${branch}',current_date - 1);
    insert into public.shifts(id,branch_id,code,name,start_time,end_time)
      values ('${shift}','${branch}','LOCK','Lock test','09:00','17:00');
    insert into public.work_schedules(id,employee_id,branch_id,shift_id,work_date,scheduled_start_at,
      scheduled_end_at,shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
      values ('${schedule}','${worker}','${branch}','${shift}',current_date,
        clock_timestamp() + interval '10 minutes',
        clock_timestamp() + interval '${kind === 'adjacent' ? '12 minutes' : '8 hours'}','LOCK','Lock test',0);
  `);
  if (kind === 'overdue') {
    // Synthetic short-deadline baseline avoids waiting two hours. Seed the opening audit
    // and request explicitly. The two-out case exercises the real check-in lifecycle.
    await observer.run(`
      insert into public.attendance_sessions(schedule_id,employee_id,branch_id,original_assignment_id,
        state,checked_in_at,checkout_deadline_at,policy_version,check_in_timing)
      values ('${schedule}','${worker}','${branch}','${assignment}','OPEN',
        clock_timestamp() - interval '5 minutes',clock_timestamp() + interval '${attendanceFirst ? '2 minutes' : '8 seconds'}',1,'ON_TIME');
      with opening as (
        insert into private.attendance_requests(actor_uid,idempotency_key,intent_digest,action,
          schedule_id,branch_id,session_schedule_id,received_at,decided_at,outcome,reason_code,
          issuance_policy_version,decision_policy_version)
        select employee_id,gen_random_uuid(),sha256(convert_to(schedule_id::text,'UTF8')),'CHECK_IN',
          schedule_id,branch_id,schedule_id,checked_in_at,checked_in_at,'ACCEPTED','CHECKED_IN',1,1
        from public.attendance_sessions where schedule_id='${schedule}' returning *
      )
      insert into private.attendance_session_audit(schedule_id,request_id,event_type,occurred_at,actor_uid)
        select schedule_id,id,'CHECKED_IN',decided_at,actor_uid from opening;
    `);
  } else if (kind === 'two-out') {
    const opening = await issue(worker, schedule, 'CHECK_IN');
    assert.equal(await observer.run(`select ${opening.query(true)}->>'reason_code';`), 'CHECKED_IN');
  }
  const primary = await issue(worker, schedule, action, kind === 'expiry');
  let competingSchedule = schedule;
  if (kind === 'adjacent') {
    competingSchedule = randomUUID();
    await observer.run(`
      insert into public.work_schedules(id,employee_id,branch_id,shift_id,work_date,scheduled_start_at,
        scheduled_end_at,shift_code_snapshot,shift_name_snapshot,break_minutes_snapshot)
      select '${competingSchedule}',employee_id,branch_id,shift_id,work_date,scheduled_end_at,
        scheduled_end_at + interval '1 hour','LOCK','Adjacent',0
      from public.work_schedules where id='${schedule}';
    `);
  }
  const secondary = ['two-in', 'two-out', 'adjacent'].includes(kind)
    ? await issue(worker, competingSchedule, action) : null;
  return { worker, branch, destination, shift, schedule, primary, secondary };
}

async function compete(kind, attendanceFirst) {
  const f = await prepare(kind, attendanceFirst);
  const a = connect();
  const b = connect();
  const finish = `select ${f.primary.query(true)};`;
  const modes = { 'two-in': 'ALREADY_CHECKED_IN', 'two-out': 'ALREADY_CHECKED_OUT', adjacent: 'OTHER_SESSION_OPEN' };
  const concurrentRpc = f.secondary ? `select ${f.secondary.query(true)};`
    : kind === 'same-finalization' ? finish
      : kind === 'same-retry' ? `select ${f.primary.query(false)};` : null;
  const operations = {
    cancel: `public.phase3_work_schedule_cancel('${f.schedule}','Lock test')`,
    edit: `public.phase3_work_schedule_update('${f.schedule}','${f.worker}','${f.branch}','${f.shift}',current_date,'Edited')`,
    transfer: `public.admin_assign_user_to_branch('${f.worker}','${f.destination}')`,
    employee: `public.admin_update_employee_record('${f.worker}','Lock test',null,'FULL_TIME',current_date-1,false)`,
  };
  const side = concurrentRpc ?? ({
    branch: `update public.branches set is_active=false where id='${f.branch}'; select 'SIDE_OK';`,
    overdue: `select public.attendance_close_overdue('${f.worker}');`,
    expiry: `select 1 from public.branches where id='${f.branch}' for no key update;`,
  }[kind] ?? `do $test$ begin
    perform ${operations[kind]};
    perform set_config('phase4a.result','SIDE_OK',true);
  exception when check_violation then
    if sqlerrm <> 'Schedule already has attendance' then raise; end if;
    perform set_config('phase4a.result','GUARDED',true);
  end $test$;
  select current_setting('phase4a.result');`);

  try {
    await a.run(verifyTarget);
    await b.run(verifyTarget);
    const setup = `begin isolation level read committed;
      set local timezone = 'Asia/Ho_Chi_Minh';
      select set_config('request.jwt.claim.sub','${admin}',true);
      select set_config('request.jwt.claims','{"sub":"${admin}"}',true);
      select pg_backend_pid();`;
    const pidA = Number((await a.run(setup)).split(/\r?\n/).at(-1));
    const pidB = Number((await b.run(setup)).split(/\r?\n/).at(-1));
    assert.ok(pidA > 0 && pidB > 0);
    if (kind === 'overdue' && !attendanceFirst) {
      // Establish a deadline in the past without rewriting the immutable session.
      // Wait on the database clock while both workers still hold no fixture locks.
      await observer.run(`select pg_sleep(greatest(0, extract(epoch from
        (checkout_deadline_at - clock_timestamp()))) + 0.05)
        from public.attendance_sessions where schedule_id='${f.schedule}';`);
    }
    const first = await a.run(attendanceFirst ? finish : side);
    const second = b.run(attendanceFirst ? side : finish);
    // Defer rejection until the main flow has observed the barrier or timed out.
    second.catch(() => {});
    let waiting = false;
    for (let i = 0; i < 100; i++) {
      if (await observer.run(`select ${pidA} = any(pg_blocking_pids(${pidB}));`) === 't') {
        waiting = true;
        break;
      }
      await sleep(20);
    }
    assert.ok(waiting, 'Session B did not wait on A');
    if (kind === 'expiry') {
      assert.equal(await observer.run(`select clock_timestamp() < expires_at
        from private.attendance_challenges where id='${f.primary.challenge}';`), 't', 'B must start before expiry');
      await observer.run(`select pg_sleep(greatest(0, extract(epoch from (expires_at-clock_timestamp()))) + 0.05)
        from private.attendance_challenges where id='${f.primary.challenge}';`);
    }
    await a.run('commit;');
    const next = await second;
    await b.run('commit;');

    const denial = {
      cancel: 'SCHEDULE_CANCELLED', edit: 'VERIFICATION_CONTEXT_CHANGED', transfer: 'ASSIGNMENT_INVALID',
      employee: 'EMPLOYEE_INACTIVE', branch: 'BRANCH_INACTIVE', overdue: 'CHECKOUT_DEADLINE', expiry: 'CHALLENGE_EXPIRED',
    };
    const completed = kind === 'two-out' || (kind === 'overdue' && attendanceFirst);
    const missing = kind === 'overdue' && !attendanceFirst;
    const expected = attendanceFirst ? (completed ? 'CHECKED_OUT' : 'CHECKED_IN') : denial[kind];
    const response = JSON.parse(attendanceFirst ? first : next);
    assert.equal(response.reason_code, expected);
    if (attendanceFirst && !concurrentRpc) {
      assert.equal(next, kind === 'overdue' ? '0' : ['cancel', 'edit'].includes(kind) ? 'GUARDED' : 'SIDE_OK');
    }
    if (f.secondary) assert.equal(JSON.parse(next).reason_code, modes[kind]);
    if (kind === 'same-finalization' || kind === 'same-retry') assert.deepEqual(JSON.parse(next), response);
    const final = JSON.parse(await observer.run(`select json_build_object(
      'states', (select coalesce(json_agg(state),'[]') from public.attendance_sessions where employee_id='${f.worker}'),
      'audit', (select coalesce(json_agg(event_type order by event_type),'[]') from private.attendance_session_audit
        where schedule_id in (select schedule_id from public.attendance_sessions where employee_id='${f.worker}')),
      'requests', (select coalesce(json_object_agg(r.idempotency_key,
        json_build_array(r.outcome, r.reason_code, c.consumed_at is not null)), '{}')
        from private.attendance_requests r left join private.attendance_challenges c on c.request_id=r.id
        where r.actor_uid='${f.worker}')
    );`));
    assert.deepEqual(final.states, completed ? ['COMPLETED'] : missing ? ['MISSING_CHECKOUT'] : attendanceFirst ? ['OPEN'] : []);
    assert.deepEqual(final.audit, completed ? ['CHECKED_IN', 'CHECKED_OUT']
      : missing ? ['CHECKED_IN', 'MISSING_CHECKOUT'] : attendanceFirst ? ['CHECKED_IN'] : []);
    assert.deepEqual(final.requests[f.primary.request], [attendanceFirst ? 'ACCEPTED' : 'REJECTED', expected, true]);
    if (f.secondary) assert.deepEqual(final.requests[f.secondary.request], ['REJECTED', modes[kind], true]);
    assert.equal(Object.keys(final.requests).length, 1 + Number(Boolean(f.secondary)) + Number(['two-out', 'overdue'].includes(kind)));
    console.log(kind, attendanceFirst ? 'attendance first' : 'competing operation first', 'PASS');
  } finally {
    a.close();
    b.close();
  }
}

try {
  await observer.run(verifyTarget);
  await observer.run(fresh);
  await observer.run(`set timezone = 'Asia/Ho_Chi_Minh';
  insert into auth.users(id,email) values ('${admin}','${admin}@example.com');
  update public.profiles set role='ADMIN' where id='${admin}';
  insert into private.attendance_trusted_verifiers select 'local-lock-test', factor
    from unnest(array['GPS','PUBLIC_IPV4','FACE_1_TO_1','LIVENESS']) as factors(factor);`);
  const cases = ['cancel', 'edit', 'transfer', 'employee', 'branch', 'overdue'];
  for (const kind of cases) {
    await compete(kind, true);
    await compete(kind, false);
  }
  await compete('expiry', false);
  for (const kind of ['two-in', 'two-out', 'same-finalization', 'same-retry', 'adjacent']) await compete(kind, true);
} finally {
  observer.close();
}
