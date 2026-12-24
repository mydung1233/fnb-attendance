import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

if (!process.argv[2]) throw new Error('Provide the absolute path to the temporary PGlite dist directory.');
const dist = resolve(process.argv[2]);
const { PGlite } = await import(pathToFileURL(join(dist, 'index.js')));
const { btree_gist } = await import(pathToFileURL(join(dist, 'contrib', 'btree_gist.js')));
const db = new PGlite({ extensions: { btree_gist } });
const migrations = new URL('../../supabase/migrations/', import.meta.url);
const fixtureSql = async file => (await readFile(new URL(file, import.meta.url), 'utf8'))
  // PGlite reports its sole backend as PID 0 and its advisory locks with a NULL pid.
  .replaceAll('pid=pg_backend_pid()', 'coalesce(pid,0)=pg_backend_pid()')
  .replace(/^\\ir phase4a\.target\.sql\r?$/gm, '');
try {
  await db.exec(await fixtureSql('phase4a.bootstrap.sql'));
  await db.exec(`
    create role authenticator nologin;
    create table auth.sessions (
      id uuid primary key, user_id uuid not null references auth.users(id)
    );
    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      bucket_id text references storage.buckets(id), name text, created_at timestamptz not null default now(), primary key (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated, anon;
    grant select, insert, delete on storage.objects to authenticated, anon;
  `);
  const { readdir } = await import('node:fs/promises');
  for (const name of (await readdir(migrations)).sort()) {
    if (!name.endsWith('.sql')) continue;
    if (!['--payroll','--grace','--absence','--review'].includes(process.argv[3]) && name.startsWith('202612070003_')) {
      await db.exec((await fixtureSql('phase45.local.sql')).replace('\\ir phase4a.fresh.sql', await fixtureSql('phase4a.fresh.sql')));
    }
    if (name.startsWith('202612070001_')) {
      const { rows: [baseline] } = await db.query(`
        select to_regprocedure('public.attendance_submit(uuid,uuid,uuid,text,bytea,bytea)') is not null as legacy_writer,
               to_regprocedure('biometric_private.read_verification_template(uuid)') is not null as template_reader
      `);
      if (!baseline.legacy_writer || !baseline.template_reader) throw new Error('Unexpected pre-cutover schema');
    }
    // Mirror the externally provisioned role in the isolated test database.
    if (name.startsWith('202612240001_')) {
      await db.exec(`do $fixture$ begin
        if not exists(select from pg_roles where rolname='face_enrollment_login') then
          create role face_enrollment_login nologin in role face_enrollment_executor;
        end if;
      end $fixture$;`);
    }
    await db.exec(await readFile(new URL(name, migrations), 'utf8'));
  }
  if (process.argv[3] === '--review') {
    await db.exec(await fixtureSql('review.local.sql'));
    await db.exec(await fixtureSql('timesheet-closing.local.sql'));
    console.log('PASS: timesheet reconciliation');
  } else if (process.argv[3] === '--absence') {
    await db.exec(await fixtureSql('timesheet-closing.local.sql'));
    console.log('PASS: monthly closing and locks');
    await db.exec(await fixtureSql('absence.local.sql'));
    console.log('PASS: absence and early closing');
  } else if (process.argv[3] === '--grace') {
    const helper = (await fixtureSql('attendance-settings-boundaries.local.sql')).split(/do \$\$\s+declare\s+worker uuid/)[0];
    if (helper.includes('rollback;')) throw new Error('Missing deterministic punch fixture');
    await db.exec(helper + await fixtureSql('minute-grace.local.sql'));
    console.log('PASS: minute grace, attendance, corrections, closing and payslip');
  } else if (process.argv[3] === '--payroll') {
    await db.exec(await fixtureSql('payroll.local.sql'));
    await db.exec(await fixtureSql('payroll-additions.local.sql'));
    console.log('PASS: payroll calculations, access, snapshots and transitions');
  } else {
    await db.exec(await fixtureSql('attendance-mvp.local.sql'));
    await db.exec(await fixtureSql('shift-workflow.local.sql'));
    await db.exec(await fixtureSql('shift-notifications.local.sql'));
    await db.exec(await fixtureSql('attendance-corrections.local.sql'));
    await db.exec(await fixtureSql('timesheet-closing.local.sql'));
    await db.exec(await fixtureSql('internal-newsfeed.local.sql'));
    console.log('PASS: isolated attendance, requests, reminders, corrections, monthly closing and internal newsfeed');
  }
} finally {
  await db.close();
}
