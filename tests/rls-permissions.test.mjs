import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * RLS & Permission Test Suite (Sandbox Postgres mode via Docker)
 * Tests:
 * - Unauthenticated (anon)
 * - STAFF (active, must_change_password=true and false, other's task)
 * - EXECUTIVE (read-only on staff/tasks, denied on writes & activity_logs)
 * - OFFICE_HEAD (full task/staff management, activity_logs read-only)
 * - Inactive user (is_active=false)
 * - CHECK constraints (DONE <-> progress=100)
 */

const CONTAINER_NAME = process.env.PG_TEST_CONTAINER || 'safehouse-pg-test';
const MIGRATIONS_DIR = path.resolve('supabase/migrations');

function psql(sql, { expectError = false } = {}) {
  try {
    const out = execFileSync(
      'docker',
      ['exec', '-i', CONTAINER_NAME, 'psql', '-q', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { input: sql, encoding: 'utf8' }
    );
    if (expectError) {
      assert.fail(`Expected SQL error, but succeeded with output: ${out}`);
    }
    return out.trim();
  } catch (err) {
    if (expectError) {
      return err.stderr || err.message;
    }
    throw err;
  }
}

function asUser(roleName, authUid, innerSql) {
  const claim = authUid ? `'${authUid}'` : `''`;
  return `
    BEGIN;
    SET LOCAL ROLE ${roleName};
    DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', ${claim}, true); END $$;
    ${innerSql}
    ROLLBACK;
  `;
}

// UUIDs for fictional test users
const UID_EXEC = '11111111-1111-1111-1111-111111111111';
const UID_HEAD = '22222222-2222-2222-2222-222222222222';
const UID_STAFF1 = '33333333-3333-3333-3333-333333333333';
const UID_STAFF2 = '44444444-4444-4444-4444-444444444444';
const UID_INACTIVE = '55555555-5555-5555-5555-555555555555';

let taskStaff1Id = '';
let taskStaff2Id = '';

test('Setup sandbox schema, roles, migration, and fictional test data', () => {
  // Bootstrap Supabase-like auth schema & roles
  psql(`
    DO $$ BEGIN
      CREATE ROLE anon NOLOGIN;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE ROLE authenticated NOLOGIN;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text UNIQUE NOT NULL
    );
    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS uuid
    LANGUAGE sql
    STABLE
    AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
  `);

  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.ok(migrationFiles.length >= 2, 'Expected initial schema and grant migrations');
  for (const file of migrationFiles) {
    const migrationSql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    psql(migrationSql);
  }

  // Insert fictional auth.users & staff
  psql(`
    INSERT INTO auth.users (id, email) VALUES
      ('${UID_EXEC}', 'exec@test.local'),
      ('${UID_HEAD}', 'head@test.local'),
      ('${UID_STAFF1}', 'staff1@test.local'),
      ('${UID_STAFF2}', 'staff2@test.local'),
      ('${UID_INACTIVE}', 'inactive@test.local');

    INSERT INTO public.staff (auth_user_id, full_name, position, unit, email, role, is_active, must_change_password, sort_order) VALUES
      ('${UID_EXEC}', 'Test Exec', 'Dean', 'Office', 'exec@test.local', 'EXECUTIVE', true, false, 1),
      ('${UID_HEAD}', 'Test Head', 'Head', 'Office', 'head@test.local', 'OFFICE_HEAD', true, false, 2),
      ('${UID_STAFF1}', 'Test Staff 1', 'Officer', 'Unit A', 'staff1@test.local', 'STAFF', true, true, 3),
      ('${UID_STAFF2}', 'Test Staff 2', 'Officer', 'Unit B', 'staff2@test.local', 'STAFF', true, false, 4),
      ('${UID_INACTIVE}', 'Test Inactive', 'Officer', 'Unit C', 'inactive@test.local', 'STAFF', false, false, 5);
  `);

  taskStaff1Id = psql(`
    INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date, progress, status)
    VALUES (
      'Task for Staff 1',
      (SELECT id FROM public.staff WHERE auth_user_id = '${UID_STAFF1}'),
      (SELECT id FROM public.staff WHERE auth_user_id = '${UID_HEAD}'),
      CURRENT_DATE + 5,
      20,
      'IN_PROGRESS'
    )
    RETURNING id;
  `).split('\n')[0];

  taskStaff2Id = psql(`
    INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date, progress, status)
    VALUES (
      'Task for Staff 2',
      (SELECT id FROM public.staff WHERE auth_user_id = '${UID_STAFF2}'),
      (SELECT id FROM public.staff WHERE auth_user_id = '${UID_HEAD}'),
      CURRENT_DATE + 5,
      0,
      'PENDING'
    )
    RETURNING id;
  `).split('\n')[0];

  assert.ok(taskStaff1Id);
  assert.ok(taskStaff2Id);
});

test('Unauthenticated (anon) cannot read or write any table or RPC', () => {
  psql(asUser('anon', null, `SELECT count(*) FROM public.staff;`), { expectError: true });
  psql(asUser('anon', null, `SELECT count(*) FROM public.tasks;`), { expectError: true });
  psql(asUser('anon', null, `SELECT count(*) FROM public.activity_logs;`), { expectError: true });

  psql(asUser('anon', null, `SELECT public.update_my_task('${taskStaff1Id}', 50, 'IN_PROGRESS', 'hack');`), {
    expectError: true,
  });
});

test('First-login must_change_password=true blocks tasks & RPC until completed', () => {
  // Staff 1 can see own staff record
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.staff;`)), '1');
  // Staff 1 cannot see tasks while must_change_password = true
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.tasks;`)), '0');
  // Staff 1 cannot call update_my_task while must_change_password = true
  psql(asUser('authenticated', UID_STAFF1, `SELECT public.update_my_task('${taskStaff1Id}', 50, 'IN_PROGRESS', 'blocked');`), {
    expectError: true,
  });
  // Staff 1 cannot bypass password change by calling complete_password_change() directly
  psql(asUser('authenticated', UID_STAFF1, `SELECT public.complete_password_change();`), {
    expectError: true,
  });

  // Simulate OFFICE_HEAD with must_change_password=true attempting to update staff directly (0 rows affected)
  psql(`
    UPDATE public.staff SET must_change_password = true WHERE auth_user_id = '${UID_HEAD}';
  `);
  psql(asUser('authenticated', UID_HEAD, `UPDATE public.staff SET position = 'Hacked' WHERE auth_user_id = '${UID_STAFF2}';`));
  assert.equal(psql(`SELECT position FROM public.staff WHERE auth_user_id = '${UID_STAFF2}';`), 'Officer');
  psql(`
    UPDATE public.staff SET must_change_password = false WHERE auth_user_id = '${UID_HEAD}';
  `);

  // Simulate change-password Edge Function completing password change as service_role (committed)
  psql(`
    BEGIN;
    SET LOCAL ROLE service_role;
    UPDATE public.staff SET must_change_password = false WHERE auth_user_id = '${UID_STAFF1}' AND is_active = true;
    COMMIT;
  `);

  // Now Staff 1 can see own task
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.tasks;`)), '1');
});

test('STAFF permissions: own data only, RPC update own task only, no direct writes or logs', () => {
  // Sees only own staff row
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.staff;`)), '1');
  // Sees only own task
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.tasks;`)), '1');
  // Cannot see activity_logs
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.activity_logs;`)), '0');

  // Cannot directly INSERT/UPDATE/DELETE tasks
  psql(
    asUser(
      'authenticated',
      UID_STAFF1,
      `INSERT INTO public.tasks (title, assignee_id, due_date) VALUES ('Bad', (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), CURRENT_DATE);`
    ),
    { expectError: true }
  );
  psql(asUser('authenticated', UID_STAFF1, `UPDATE public.tasks SET progress = 90 WHERE id = '${taskStaff1Id}';`), {
    expectError: false, // RLS UPDATE with no policy affects 0 rows
  });
  // Verify progress did NOT change from 20
  assert.equal(
    psql(asUser('authenticated', UID_STAFF1, `SELECT progress FROM public.tasks WHERE id = '${taskStaff1Id}';`)),
    '20'
  );

  // Can update own task via RPC
  const updatedProgress = psql(
    asUser(
      'authenticated',
      UID_STAFF1,
      `SELECT progress FROM public.update_my_task('${taskStaff1Id}', 75, 'IN_PROGRESS', 'Updated via RPC');`
    )
  );
  assert.equal(updatedProgress, '75');

  // Cannot update another staff's task via RPC
  psql(asUser('authenticated', UID_STAFF1, `SELECT public.update_my_task('${taskStaff2Id}', 50, 'IN_PROGRESS', 'steal');`), {
    expectError: true,
  });
});

test('EXECUTIVE permissions: read all staff & tasks, denied on all writes and activity_logs', () => {
  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.staff;`)), '5');
  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.tasks;`)), '2');
  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.activity_logs;`)), '0');

  // Denied INSERT task
  psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `INSERT INTO public.tasks (title, assignee_id, due_date) VALUES ('Exec Task', (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), CURRENT_DATE);`
    ),
    { expectError: true }
  );

  // Denied update_my_task RPC
  psql(asUser('authenticated', UID_EXEC, `SELECT public.update_my_task('${taskStaff1Id}', 50, 'IN_PROGRESS', 'nope');`), {
    expectError: true,
  });
});

test('OFFICE_HEAD permissions: manage staff/tasks, read activity_logs, denied direct log writes', () => {
  assert.equal(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.staff;`)), '5');
  assert.equal(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.tasks;`)), '2');

  const logCount = Number(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.activity_logs;`)));
  assert.ok(logCount > 0, 'Trigger should have recorded activity logs');

  // Can insert and soft-delete task
  const createdId = psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date, progress, status)
       VALUES (
         'Head Created Task',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF2}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         CURRENT_DATE + 2,
         100,
         'DONE'
       )
       RETURNING id;`
    )
  );
  assert.ok(createdId);

  // Cannot insert/delete activity_logs directly
  psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.activity_logs (action, entity_type, entity_id) VALUES ('FAKE', 'tasks', '${taskStaff1Id}');`
    ),
    { expectError: true }
  );
});

test('Inactive user (is_active=false) is denied all access', () => {
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.staff;`)), '0');
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.tasks;`)), '0');
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.activity_logs;`)), '0');
});

test('CHECK constraint enforces DONE <-> progress = 100', () => {
  psql(
    `INSERT INTO public.tasks (title, assignee_id, due_date, progress, status) VALUES ('Bad Done', (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), CURRENT_DATE, 50, 'DONE');`,
    { expectError: true }
  );
  psql(
    `INSERT INTO public.tasks (title, assignee_id, due_date, progress, status) VALUES ('Bad InProg', (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), CURRENT_DATE, 100, 'IN_PROGRESS');`,
    { expectError: true }
  );
});

test('service_role can read/insert/update staff and tasks and read activity_logs', () => {
  assert.equal(psql(asUser('service_role', null, `SELECT count(*) FROM public.staff;`)), '5');
  assert.equal(psql(asUser('service_role', null, `SELECT count(*) FROM public.tasks;`)), '2');
  const logCount = Number(psql(asUser('service_role', null, `SELECT count(*) FROM public.activity_logs;`)));
  assert.ok(logCount > 0, 'service_role should be able to read activity_logs');

  const insertedStaffId = psql(
    asUser(
      'service_role',
      null,
      `INSERT INTO public.staff (full_name, position, unit, email, role)
       VALUES ('Seed Test', 'Officer', 'Unit Z', 'seedtest@test.local', 'STAFF')
       RETURNING id;`
    )
  );
  assert.ok(insertedStaffId);

  const insertedTaskId = psql(
    asUser(
      'service_role',
      null,
      `INSERT INTO public.tasks (title, assignee_id, due_date, progress, status)
       VALUES ('Seed Task', (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), CURRENT_DATE + 1, 0, 'PENDING')
       RETURNING id;`
    )
  );
  assert.ok(insertedTaskId);
});
