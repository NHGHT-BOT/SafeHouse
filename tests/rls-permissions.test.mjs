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
const UID_SUPER = '00000000-0000-0000-0000-000000000001';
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
      ('${UID_SUPER}', 'super@test.local'),
      ('${UID_EXEC}', 'exec@test.local'),
      ('${UID_HEAD}', 'head@test.local'),
      ('${UID_STAFF1}', 'staff1@test.local'),
      ('${UID_STAFF2}', 'staff2@test.local'),
      ('${UID_INACTIVE}', 'inactive@test.local');

    INSERT INTO public.staff (auth_user_id, full_name, position, unit, email, role, is_active, must_change_password, sort_order) VALUES
      ('${UID_SUPER}', 'Test Super Admin', 'System Admin', 'IT', 'super@test.local', 'SUPER_ADMIN', true, false, 0),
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
  psql(asUser('anon', null, `SELECT count(*) FROM public.task_notifications;`), { expectError: true });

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

test('STAFF permissions: own data only, RPC update own task only, no direct writes, logs, or notifications', () => {
  // Sees only own staff row
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.staff;`)), '1');
  // Sees only own task
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.tasks;`)), '1');
  // Cannot see activity_logs or task_notifications
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.activity_logs;`)), '0');
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.task_notifications;`)), '0');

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

  // Cannot insert MANUAL_REVIEW notification as STAFF
  psql(
    asUser(
      'authenticated',
      UID_STAFF1,
      `INSERT INTO public.task_notifications (task_id, recipient_id, sender_id, trigger_type, message)
       VALUES ('${taskStaff1Id}', (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), 'MANUAL_REVIEW', 'Bad');`
    ),
    { expectError: true }
  );
});

test('EXECUTIVE permissions: manage all tasks (for any active staff), denied staff writes and activity_logs', () => {
  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.staff;`)), '6');
  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.tasks;`)), '2');
  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.activity_logs;`)), '0');

  // Allowed INSERT task assigned to STAFF, OFFICE_HEAD, and EXECUTIVE
  const execTaskStaff = psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
       VALUES ('Exec Task Staff', (SELECT id FROM public.staff WHERE auth_user_id='${UID_STAFF1}'), (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), CURRENT_DATE + 3)
       RETURNING id;`
    )
  );
  assert.ok(execTaskStaff);

  const execTaskHead = psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
       VALUES ('Exec Task Head', (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'), (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), CURRENT_DATE + 3)
       RETURNING id;`
    )
  );
  assert.ok(execTaskHead);

  const execTaskSelf = psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
       VALUES ('Exec Task Self', (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), CURRENT_DATE + 3)
       RETURNING id;`
    )
  );
  assert.ok(execTaskSelf);

  // Allowed UPDATE existing task
  const updatedTitle = psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `UPDATE public.tasks SET title = 'Updated by Exec' WHERE id = '${taskStaff1Id}' RETURNING title;`
    )
  );
  assert.equal(updatedTitle, 'Updated by Exec');

  // Denied UPDATE staff table (0 rows affected)
  psql(asUser('authenticated', UID_EXEC, `UPDATE public.staff SET position = 'Hacked' WHERE auth_user_id = '${UID_STAFF2}';`));
  assert.equal(psql(`SELECT position FROM public.staff WHERE auth_user_id = '${UID_STAFF2}';`), 'Officer');

  // Denied update_my_task RPC (EXECUTIVE uses direct UPDATE policy instead)
  psql(asUser('authenticated', UID_EXEC, `SELECT public.update_my_task('${taskStaff1Id}', 50, 'IN_PROGRESS', 'nope');`), {
    expectError: true,
  });
});

test('SUPER_ADMIN permissions: manage all tasks, all staff roles, read activity_logs, send manual review notices', () => {
  assert.equal(psql(asUser('authenticated', UID_SUPER, `SELECT count(*) FROM public.staff;`)), '6');
  assert.equal(psql(asUser('authenticated', UID_SUPER, `SELECT count(*) FROM public.tasks;`)), '2');
  const logCount = Number(psql(asUser('authenticated', UID_SUPER, `SELECT count(*) FROM public.activity_logs;`)));
  assert.ok(logCount > 0, 'SUPER_ADMIN should read activity_logs');

  // Can insert and update tasks for anyone including EXECUTIVE
  const superTaskId = psql(
    asUser(
      'authenticated',
      UID_SUPER,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
       VALUES ('Super Task Exec', (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), (SELECT id FROM public.staff WHERE auth_user_id='${UID_SUPER}'), CURRENT_DATE + 2)
       RETURNING id;`
    )
  );
  assert.ok(superTaskId);

  // Can update any staff row (including SUPER_ADMIN)
  const updatedPos = psql(
    asUser(
      'authenticated',
      UID_SUPER,
      `UPDATE public.staff SET position = 'Lead Admin' WHERE auth_user_id = '${UID_SUPER}' RETURNING position;`
    )
  );
  assert.equal(updatedPos, 'Lead Admin');

  // Can send MANUAL_REVIEW notification to active EXECUTIVE
  const notifId = psql(
    asUser(
      'authenticated',
      UID_SUPER,
      `INSERT INTO public.task_notifications (task_id, recipient_id, sender_id, trigger_type, message)
       VALUES (
         '${taskStaff1Id}',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_SUPER}'),
         'MANUAL_REVIEW',
         'Review from super admin'
       )
       RETURNING id;`
    )
  );
  assert.ok(notifId);

  // Cannot write activity_logs directly
  psql(
    asUser(
      'authenticated',
      UID_SUPER,
      `INSERT INTO public.activity_logs (action, entity_type, entity_id) VALUES ('FAKE', 'tasks', '${taskStaff1Id}');`
    ),
    { expectError: true }
  );
});

test('OFFICE_HEAD permissions: manage non-executive tasks only, cannot touch SUPER_ADMIN, read activity_logs, denied direct log writes', () => {
  assert.equal(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.staff;`)), '6');
  assert.equal(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.tasks;`)), '2');

  const logCount = Number(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.activity_logs;`)));
  assert.ok(logCount > 0, 'Trigger should have recorded activity logs');

  // Can insert task for STAFF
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

  // Can insert task for OFFICE_HEAD (self)
  const createdSelf = psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date, progress, status)
       VALUES (
         'Head Self Task',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         CURRENT_DATE + 2,
         0,
         'PENDING'
       )
       RETURNING id;`
    )
  );
  assert.ok(createdSelf);

  // Denied INSERT task assigned to EXECUTIVE
  psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
       VALUES (
         'Head To Exec Forbidden',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         CURRENT_DATE + 2
       );`
    ),
    { expectError: true }
  );

  // Denied INSERT task assigned to SUPER_ADMIN
  psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
       VALUES (
         'Head To Super Forbidden',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_SUPER}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         CURRENT_DATE + 2
       );`
    ),
    { expectError: true }
  );

  // Denied reassigning an existing STAFF task to EXECUTIVE
  psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `UPDATE public.tasks SET assignee_id = (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}') WHERE id = '${taskStaff1Id}';`
    ),
    { expectError: true }
  );

  // Denied modifying SUPER_ADMIN staff row (0 rows affected)
  psql(asUser('authenticated', UID_HEAD, `UPDATE public.staff SET position = 'Hacked Super' WHERE auth_user_id = '${UID_SUPER}';`));
  assert.equal(psql(`SELECT position FROM public.staff WHERE auth_user_id = '${UID_SUPER}';`), 'System Admin');

  // Denied escalating any staff row to SUPER_ADMIN
  psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `UPDATE public.staff SET role = 'SUPER_ADMIN' WHERE auth_user_id = '${UID_STAFF2}';`
    ),
    { expectError: true }
  );

  // Insert a task owned by EXECUTIVE (committed) and verify OFFICE_HEAD cannot update/soft-delete it
  const execOwnedTaskId = psql(`
    INSERT INTO public.tasks (title, assignee_id, assigner_id, due_date)
    VALUES ('Exec Owned', (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'), CURRENT_DATE + 4)
    RETURNING id;
  `).split('\n')[0];

  psql(asUser('authenticated', UID_HEAD, `UPDATE public.tasks SET is_deleted = true WHERE id = '${execOwnedTaskId}';`));
  assert.equal(psql(`SELECT is_deleted FROM public.tasks WHERE id = '${execOwnedTaskId}';`), 'f');

  // Clean up committed test task
  psql(`DELETE FROM public.tasks WHERE id = '${execOwnedTaskId}';`);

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

test('task_notifications: auto trigger on DONE/BLOCKED, OFFICE_HEAD manual review, EXECUTIVE read/ack only', () => {
  // 1. Trigger creates STATUS_DONE notification automatically when STAFF calls update_my_task with DONE
  const notifCountInTx = psql(
    asUser(
      'authenticated',
      UID_STAFF1,
      `SELECT public.update_my_task('${taskStaff1Id}', 100, 'DONE', 'All done');
       RESET ROLE;
       SELECT count(*) FROM public.task_notifications WHERE task_id = '${taskStaff1Id}' AND trigger_type = 'STATUS_DONE';`
    )
  ).split('\n').pop();
  assert.equal(notifCountInTx, '1');

  // 2. Trigger creates STATUS_BLOCKED notification automatically when STAFF calls update_my_task with BLOCKED
  const blockedCountInTx = psql(
    asUser(
      'authenticated',
      UID_STAFF1,
      `SELECT public.update_my_task('${taskStaff1Id}', 40, 'BLOCKED', 'Waiting doc');
       RESET ROLE;
       SELECT count(*) FROM public.task_notifications WHERE task_id = '${taskStaff1Id}' AND trigger_type = 'STATUS_BLOCKED';`
    )
  ).split('\n').pop();
  assert.equal(blockedCountInTx, '1');

  // 3. OFFICE_HEAD can insert MANUAL_REVIEW notification for active EXECUTIVE
  const manualId = psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.task_notifications (task_id, recipient_id, sender_id, trigger_type, message)
       VALUES (
         '${taskStaff1Id}',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         'MANUAL_REVIEW',
         'Please review'
       )
       RETURNING id;`
    )
  );
  assert.ok(manualId);

  // 4. OFFICE_HEAD cannot spoof trigger_type != MANUAL_REVIEW
  psql(
    asUser(
      'authenticated',
      UID_HEAD,
      `INSERT INTO public.task_notifications (task_id, recipient_id, sender_id, trigger_type, message)
       VALUES (
         '${taskStaff1Id}',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'),
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
         'STATUS_DONE',
         'Spoof'
       );`
    ),
    { expectError: true }
  );

  // 5. Commit a notification and verify EXECUTIVE can read and update is_read/read_at, but NOT message
  const committedNotifId = psql(`
    INSERT INTO public.task_notifications (task_id, recipient_id, sender_id, trigger_type, message)
    VALUES (
      '${taskStaff1Id}',
      (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'),
      (SELECT id FROM public.staff WHERE auth_user_id='${UID_HEAD}'),
      'MANUAL_REVIEW',
      'Committed review notice'
    )
    RETURNING id;
  `).split('\n')[0];

  assert.equal(psql(asUser('authenticated', UID_EXEC, `SELECT count(*) FROM public.task_notifications;`)), '1');
  assert.equal(psql(asUser('authenticated', UID_HEAD, `SELECT count(*) FROM public.task_notifications;`)), '1');
  assert.equal(psql(asUser('authenticated', UID_STAFF1, `SELECT count(*) FROM public.task_notifications;`)), '0');

  // EXECUTIVE can mark own notification as read
  const readFlag = psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `UPDATE public.task_notifications SET is_read = true, read_at = now() WHERE id = '${committedNotifId}' RETURNING is_read;`
    )
  );
  assert.equal(readFlag, 't');

  // EXECUTIVE cannot mutate notification message (column-level UPDATE grant)
  psql(
    asUser(
      'authenticated',
      UID_EXEC,
      `UPDATE public.task_notifications SET message = 'Tampered' WHERE id = '${committedNotifId}';`
    ),
    { expectError: true }
  );

  // Clean up committed notification
  psql(`DELETE FROM public.task_notifications WHERE id = '${committedNotifId}';`);
});

test('Inactive user (is_active=false) is denied all access', () => {
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.staff;`)), '0');
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.tasks;`)), '0');
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.activity_logs;`)), '0');
  assert.equal(psql(asUser('authenticated', UID_INACTIVE, `SELECT count(*) FROM public.task_notifications;`)), '0');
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

test('service_role can read/insert/update staff, tasks, and task_notifications and read activity_logs', () => {
  assert.equal(psql(asUser('service_role', null, `SELECT count(*) FROM public.staff;`)), '6');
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

  const insertedNotifId = psql(
    asUser(
      'service_role',
      null,
      `INSERT INTO public.task_notifications (task_id, recipient_id, trigger_type, message)
       VALUES (
         '${taskStaff1Id}',
         (SELECT id FROM public.staff WHERE auth_user_id='${UID_EXEC}'),
         'MANUAL_REVIEW',
         'Service role test'
       )
       RETURNING id;`
    )
  );
  assert.ok(insertedNotifId);
});
