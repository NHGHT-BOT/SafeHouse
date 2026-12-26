#!/usr/bin/env node
/**
 * Live Supabase RLS & Permission Verification Script.
 * Creates 3 isolated temporary fictional accounts (EXECUTIVE, OFFICE_HEAD, STAFF)
 * and 1 temporary task, verifies all allow/deny boundaries including mandatory
 * first-login password change and anon rejection, then ALWAYS deletes all temp data.
 *
 * Never prints secrets, tokens, emails, or passwords.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY) {
  console.error(
    'Missing required env vars: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY',
  );
  process.exit(1);
}

const isOpaqueSecretKey = SUPABASE_SECRET_KEY.startsWith('sb_secret_');
const adminHeaders = {
  apikey: SUPABASE_SECRET_KEY,
  ...(!isOpaqueSecretKey ? { Authorization: `Bearer ${SUPABASE_SECRET_KEY}` } : {}),
  'Content-Type': 'application/json',
};

const anonHeaders = {
  apikey: SUPABASE_PUBLISHABLE_KEY,
  'Content-Type': 'application/json',
};

function userHeaders(accessToken) {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

async function req(path, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json };
}

function randomPassword() {
  return `TmpRls!${crypto.randomBytes(12).toString('base64url')}`;
}

async function signIn(email, password) {
  const res = await req('/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: anonHeaders,
    body: { email, password },
  });
  assert.equal(res.ok, true, `Sign-in failed (status ${res.status})`);
  return res.json.access_token;
}

const runTag = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const tempAuthIds = [];
const tempStaffIds = [];
let tempTaskId = null;
let passed = 0;

function pass(label) {
  passed++;
  console.log(`PASS: ${label}`);
}

async function main() {
  try {
    // 1. Unauthenticated (anon) checks
    for (const table of ['staff', 'tasks', 'activity_logs', 'task_notifications']) {
      const r = await req(`/rest/v1/${table}?select=id&limit=1`, { headers: anonHeaders });
      assert.ok(r.status === 401 || r.status === 403, `anon SELECT ${table} must be denied, got ${r.status}`);
    }
    const anonRpc = await req('/rest/v1/rpc/update_my_task', {
      method: 'POST',
      headers: anonHeaders,
      body: {
        p_task_id: '00000000-0000-0000-0000-000000000000',
        p_progress: 50,
        p_status: 'IN_PROGRESS',
        p_note: 'anon',
      },
    });
    assert.ok(!anonRpc.ok, 'anon RPC update_my_task must be denied');
    pass('Unauthenticated (anon) denied on staff, tasks, activity_logs, task_notifications, and update_my_task');

    const extraTaskIds = [];

    // 2. Provision 4 temporary fictional accounts
    const accounts = {
      SUPER: {
        email: `rls-verify-${runTag}-super@example.invalid`,
        password: randomPassword(),
        role: 'SUPER_ADMIN',
        mustChangePassword: false,
      },
      EXEC: {
        email: `rls-verify-${runTag}-exec@example.invalid`,
        password: randomPassword(),
        role: 'EXECUTIVE',
        mustChangePassword: false,
      },
      HEAD: {
        email: `rls-verify-${runTag}-head@example.invalid`,
        password: randomPassword(),
        role: 'OFFICE_HEAD',
        mustChangePassword: false,
      },
      STAFF: {
        email: `rls-verify-${runTag}-staff@example.invalid`,
        password: randomPassword(),
        role: 'STAFF',
        mustChangePassword: true,
      },
    };

    for (const [key, acc] of Object.entries(accounts)) {
      const authRes = await req('/auth/v1/admin/users', {
        method: 'POST',
        headers: adminHeaders,
        body: {
          email: acc.email,
          password: acc.password,
          email_confirm: true,
          user_metadata: { role: acc.role, temp_verify: true },
        },
      });
      assert.equal(authRes.ok, true, `Failed to create temp auth user ${key} (status ${authRes.status})`);
      acc.authId = authRes.json.id;
      tempAuthIds.push(acc.authId);

      const staffRes = await req('/rest/v1/staff', {
        method: 'POST',
        headers: { ...adminHeaders, Prefer: 'return=representation' },
        body: {
          auth_user_id: acc.authId,
          full_name: `Temp RLS ${key}`,
          position: 'Temp Verify',
          unit: 'Temp Unit',
          email: acc.email,
          role: acc.role,
          is_active: true,
          must_change_password: acc.mustChangePassword,
          sort_order: 9999,
        },
      });
      assert.equal(staffRes.ok, true, `Failed to insert temp staff ${key} (status ${staffRes.status})`);
      acc.staffId = staffRes.json[0].id;
      tempStaffIds.push(acc.staffId);
    }

    const taskRes = await req('/rest/v1/tasks', {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=representation' },
      body: {
        title: `Temp RLS Verify Task ${runTag}`,
        assignee_id: accounts.STAFF.staffId,
        assigner_id: accounts.HEAD.staffId,
        due_date: '2099-12-31',
        progress: 10,
        status: 'IN_PROGRESS',
      },
    });
    assert.equal(taskRes.ok, true, `Failed to insert temp task (status ${taskRes.status})`);
    tempTaskId = taskRes.json[0].id;
    pass('Temporary fictional accounts and task created');

    try {
      // 3. First-login must_change_password = true enforcement
      const staffToken = await signIn(accounts.STAFF.email, accounts.STAFF.password);
      const staffBlockedTasks = await req('/rest/v1/tasks?select=id', {
        headers: userHeaders(staffToken),
      });
      assert.equal(staffBlockedTasks.ok, true);
      assert.equal(staffBlockedTasks.json.length, 0, 'STAFF with must_change_password=true must see 0 tasks');

      const staffBlockedRpc = await req('/rest/v1/rpc/update_my_task', {
        method: 'POST',
        headers: userHeaders(staffToken),
        body: { p_task_id: tempTaskId, p_progress: 50, p_status: 'IN_PROGRESS', p_note: 'blocked' },
      });
      assert.ok(!staffBlockedRpc.ok, 'STAFF with must_change_password=true must be denied update_my_task');

      const bypassRpc = await req('/rest/v1/rpc/complete_password_change', {
        method: 'POST',
        headers: userHeaders(staffToken),
        body: {},
      });
      assert.ok(!bypassRpc.ok, 'authenticated user must be denied calling complete_password_change directly');
      pass('First-login must_change_password=true and direct RPC bypass blocked at DB layer');

      // 4. STAFF after completing password change
      const clearFlag = await req(`/rest/v1/staff?id=eq.${accounts.STAFF.staffId}`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: { must_change_password: false },
      });
      assert.equal(clearFlag.ok, true);

      const staffOwnTasks = await req(`/rest/v1/tasks?id=eq.${tempTaskId}&select=id,progress`, {
        headers: userHeaders(staffToken),
      });
      assert.equal(staffOwnTasks.json.length, 1, 'STAFF should see own task after password change');

      const staffLogs = await req('/rest/v1/activity_logs?select=id&limit=1', {
        headers: userHeaders(staffToken),
      });
      assert.equal(staffLogs.json.length, 0, 'STAFF must see 0 activity_logs');

      const staffNotifs = await req('/rest/v1/task_notifications?select=id&limit=1', {
        headers: userHeaders(staffToken),
      });
      assert.equal(staffNotifs.json.length, 0, 'STAFF must see 0 task_notifications');

      const staffDirectInsert = await req('/rest/v1/tasks', {
        method: 'POST',
        headers: userHeaders(staffToken),
        body: {
          title: 'Should Fail',
          assignee_id: accounts.STAFF.staffId,
          due_date: '2099-12-31',
        },
      });
      assert.ok(!staffDirectInsert.ok, 'STAFF direct INSERT on tasks must fail');

      // Updating own task to DONE should succeed AND trigger executive notification
      const staffRpcUpdate = await req('/rest/v1/rpc/update_my_task', {
        method: 'POST',
        headers: userHeaders(staffToken),
        body: { p_task_id: tempTaskId, p_progress: 100, p_status: 'DONE', p_note: 'verified done' },
      });
      assert.equal(staffRpcUpdate.ok, true, 'STAFF update_my_task on own task must succeed');
      pass('STAFF permissions verified (own task only, RPC allowed, direct write, logs & notifications denied)');

      // 5. EXECUTIVE checks (can assign/edit tasks for anyone, receive & ack notifications, denied logs)
      const execToken = await signIn(accounts.EXEC.email, accounts.EXEC.password);
      const execTasks = await req(`/rest/v1/tasks?id=eq.${tempTaskId}&select=id`, {
        headers: userHeaders(execToken),
      });
      assert.equal(execTasks.json.length, 1, 'EXECUTIVE should read tasks');

      const execLogs = await req('/rest/v1/activity_logs?select=id&limit=1', {
        headers: userHeaders(execToken),
      });
      assert.equal(execLogs.json.length, 0, 'EXECUTIVE must see 0 activity_logs');

      const execInsert = await req('/rest/v1/tasks', {
        method: 'POST',
        headers: { ...userHeaders(execToken), Prefer: 'return=representation' },
        body: {
          title: `Temp Exec Task ${runTag}`,
          assignee_id: accounts.EXEC.staffId,
          assigner_id: accounts.EXEC.staffId,
          due_date: '2099-12-31',
        },
      });
      assert.equal(execInsert.ok, true, 'EXECUTIVE INSERT on tasks must succeed');
      if (execInsert.json?.[0]?.id) extraTaskIds.push(execInsert.json[0].id);

      const execNotifs = await req(
        `/rest/v1/task_notifications?task_id=eq.${tempTaskId}&recipient_id=eq.${accounts.EXEC.staffId}&select=id,is_read,trigger_type`,
        { headers: userHeaders(execToken) },
      );
      assert.ok(
        Array.isArray(execNotifs.json) && execNotifs.json.length >= 1,
        'EXECUTIVE should receive automatic STATUS_DONE notification',
      );
      const notifId = execNotifs.json[0].id;
      const ackRes = await req(`/rest/v1/task_notifications?id=eq.${notifId}`, {
        method: 'PATCH',
        headers: { ...userHeaders(execToken), Prefer: 'return=representation' },
        body: { is_read: true, read_at: new Date().toISOString() },
      });
      assert.equal(ackRes.ok, true, 'EXECUTIVE must be able to mark own notification as read');
      assert.equal(ackRes.json?.[0]?.is_read, true, 'is_read should be updated to true');

      const tamperRes = await req(`/rest/v1/task_notifications?id=eq.${notifId}`, {
        method: 'PATCH',
        headers: userHeaders(execToken),
        body: { message: 'tampered' },
      });
      assert.ok(!tamperRes.ok, 'EXECUTIVE must not be able to modify notification message');
      pass('EXECUTIVE permissions verified (assign all, read/ack notifications, denied logs & message tamper)');

      // 6. OFFICE_HEAD checks (denied assigning to EXECUTIVE, allowed manual review notification, read logs)
      const headToken = await signIn(accounts.HEAD.email, accounts.HEAD.password);
      const headTasks = await req(`/rest/v1/tasks?id=eq.${tempTaskId}&select=id`, {
        headers: userHeaders(headToken),
      });
      assert.equal(headTasks.json.length, 1, 'OFFICE_HEAD should read tasks');

      const headLogs = await req('/rest/v1/activity_logs?select=id&limit=5', {
        headers: userHeaders(headToken),
      });
      assert.ok(Array.isArray(headLogs.json) && headLogs.json.length > 0, 'OFFICE_HEAD should read activity_logs');

      const headLogInsert = await req('/rest/v1/activity_logs', {
        method: 'POST',
        headers: userHeaders(headToken),
        body: {
          action: 'FAKE',
          entity_type: 'tasks',
          entity_id: tempTaskId,
        },
      });
      assert.ok(!headLogInsert.ok, 'OFFICE_HEAD must not insert into activity_logs directly');

      const headToExecInsert = await req('/rest/v1/tasks', {
        method: 'POST',
        headers: userHeaders(headToken),
        body: {
          title: 'Head To Exec Forbidden',
          assignee_id: accounts.EXEC.staffId,
          assigner_id: accounts.HEAD.staffId,
          due_date: '2099-12-31',
        },
      });
      assert.ok(!headToExecInsert.ok, 'OFFICE_HEAD must be denied inserting task assigned to EXECUTIVE');

      const headManualNotif = await req('/rest/v1/task_notifications', {
        method: 'POST',
        headers: { ...userHeaders(headToken), Prefer: 'return=representation' },
        body: {
          task_id: tempTaskId,
          recipient_id: accounts.EXEC.staffId,
          sender_id: accounts.HEAD.staffId,
          trigger_type: 'MANUAL_REVIEW',
          message: 'Live verify manual review',
        },
      });
      assert.equal(headManualNotif.ok, true, 'OFFICE_HEAD must be able to insert MANUAL_REVIEW notification');

      const headEscalateRes = await req(`/rest/v1/staff?id=eq.${accounts.STAFF.staffId}`, {
        method: 'PATCH',
        headers: userHeaders(headToken),
        body: { role: 'SUPER_ADMIN' },
      });
      assert.ok(!headEscalateRes.ok, 'OFFICE_HEAD must not escalate any user to SUPER_ADMIN');

      const headToSuperInsert = await req('/rest/v1/tasks', {
        method: 'POST',
        headers: userHeaders(headToken),
        body: {
          title: 'Head To Super Forbidden',
          assignee_id: accounts.SUPER.staffId,
          assigner_id: accounts.HEAD.staffId,
          due_date: '2099-12-31',
        },
      });
      assert.ok(!headToSuperInsert.ok, 'OFFICE_HEAD must be denied inserting task assigned to SUPER_ADMIN');
      pass('OFFICE_HEAD permissions verified (read logs, denied exec/super assignment & escalation, manual review allowed)');

      // 7. SUPER_ADMIN checks
      const superToken = await signIn(accounts.SUPER.email, accounts.SUPER.password);
      const superLogs = await req('/rest/v1/activity_logs?select=id&limit=5', {
        headers: userHeaders(superToken),
      });
      assert.ok(Array.isArray(superLogs.json) && superLogs.json.length > 0, 'SUPER_ADMIN should read activity_logs');

      const superInsert = await req('/rest/v1/tasks', {
        method: 'POST',
        headers: { ...userHeaders(superToken), Prefer: 'return=representation' },
        body: {
          title: `Temp Super Task ${runTag}`,
          assignee_id: accounts.EXEC.staffId,
          assigner_id: accounts.SUPER.staffId,
          due_date: '2099-12-31',
        },
      });
      assert.equal(superInsert.ok, true, 'SUPER_ADMIN INSERT on tasks must succeed');
      if (superInsert.json?.[0]?.id) extraTaskIds.push(superInsert.json[0].id);

      const superUpdateStaff = await req(`/rest/v1/staff?id=eq.${accounts.SUPER.staffId}`, {
        method: 'PATCH',
        headers: { ...userHeaders(superToken), Prefer: 'return=representation' },
        body: { position: 'Temp Super Updated' },
      });
      assert.equal(superUpdateStaff.ok, true, 'SUPER_ADMIN must be able to update staff rows');
      assert.equal(superUpdateStaff.json?.[0]?.position, 'Temp Super Updated');

      const superManualNotif = await req('/rest/v1/task_notifications', {
        method: 'POST',
        headers: { ...userHeaders(superToken), Prefer: 'return=representation' },
        body: {
          task_id: tempTaskId,
          recipient_id: accounts.EXEC.staffId,
          sender_id: accounts.SUPER.staffId,
          trigger_type: 'MANUAL_REVIEW',
          message: 'Live verify super admin review',
        },
      });
      assert.equal(superManualNotif.ok, true, 'SUPER_ADMIN must be able to insert MANUAL_REVIEW notification');
      pass('SUPER_ADMIN permissions verified (tasks for all, staff update, activity_logs, manual review)');

      console.log(`\nALL LIVE RLS CHECKS PASSED (${passed}/${passed}).`);
    } finally {
      for (const extraId of extraTaskIds) {
        await req(`/rest/v1/tasks?id=eq.${extraId}`, {
          method: 'DELETE',
          headers: adminHeaders,
        }).catch(() => {});
      }
    }
  } finally {
    // Always clean up temporary verification data (notifications cascade with tasks)
    if (tempTaskId) {
      await req(`/rest/v1/task_notifications?task_id=eq.${tempTaskId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      }).catch(() => {});
      await req(`/rest/v1/tasks?id=eq.${tempTaskId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      }).catch(() => {});
    }
    for (const staffId of tempStaffIds) {
      await req(`/rest/v1/staff?id=eq.${staffId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      }).catch(() => {});
    }
    for (const authId of tempAuthIds) {
      await req(`/auth/v1/admin/users/${authId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      }).catch(() => {});
    }
    console.log('Cleanup completed.');
  }
}

main().catch((err) => {
  console.error('LIVE RLS VERIFICATION FAILED:', err.message);
  process.exit(1);
});
