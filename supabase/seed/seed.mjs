#!/usr/bin/env node
/**
 * Idempotent seed script for Supabase Auth, public.staff, and sample public.tasks.
 * Reads SUPABASE_URL, SUPABASE_SECRET_KEY, and STAFF_JSON from environment variables.
 * Never prints PII (names, emails, passwords) or secret keys to stdout/stderr.
 */

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const STAFF_JSON_RAW = process.env.STAFF_JSON;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !STAFF_JSON_RAW) {
  console.error('Missing required environment variables: SUPABASE_URL, SUPABASE_SECRET_KEY, STAFF_JSON');
  process.exit(1);
}

let staffList;
try {
  staffList = JSON.parse(STAFF_JSON_RAW);
  if (!Array.isArray(staffList) || staffList.length === 0) {
    throw new Error('STAFF_JSON must be a non-empty JSON array');
  }
} catch (err) {
  console.error('Invalid STAFF_JSON format:', err.message);
  process.exit(1);
}

const isOpaqueSecretKey = SUPABASE_SECRET_KEY.startsWith('sb_secret_');
const adminHeaders = {
  apikey: SUPABASE_SECRET_KEY,
  ...(!isOpaqueSecretKey ? { Authorization: `Bearer ${SUPABASE_SECRET_KEY}` } : {}),
  'Content-Type': 'application/json',
};

async function apiFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      ...adminHeaders,
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const code = json?.code || res.status;
    throw new Error(`Supabase API error on ${path} (status ${res.status}, code ${code})`);
  }
  return json;
}

function formatDateOffset(daysOffset) {
  const d = new Date(Date.now() + daysOffset * 86400000);
  return d.toISOString().slice(0, 10);
}

async function main() {
  // 1. Fetch existing auth users (paginated up to 1000)
  const usersResp = await apiFetch('/auth/v1/admin/users?page=1&per_page=1000');
  const existingUsers = Array.isArray(usersResp?.users) ? usersResp.users : [];
  const authByEmail = new Map(
    existingUsers
      .filter((u) => u.email)
      .map((u) => [u.email.toLowerCase(), u.id])
  );

  // 2. Fetch existing staff records
  const existingStaff = await apiFetch('/rest/v1/staff?select=id,email,auth_user_id');
  const staffByEmail = new Map(
    existingStaff.map((s) => [s.email.toLowerCase(), s])
  );

  let authCreated = 0;
  let staffInserted = 0;
  let staffUpdated = 0;

  for (let idx = 0; idx < staffList.length; idx++) {
    const item = staffList[idx];
    const email = String(item.email || '').trim().toLowerCase();
    const password = String(item.temp_password || '');

    if (!email || !password || !item.full_name || !item.position || !item.unit || !item.role) {
      throw new Error(`Staff record at index ${idx} is missing required fields`);
    }

    let authUserId = authByEmail.get(email);
    if (!authUserId) {
      const created = await apiFetch('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
          user_metadata: { role: item.role },
        }),
      });
      authUserId = created.id;
      authByEmail.set(email, authUserId);
      authCreated++;
    }

    const existingRow = staffByEmail.get(email);
    const payload = {
      auth_user_id: authUserId,
      full_name: item.full_name,
      position: item.position,
      position_level: item.position_level || null,
      unit: item.unit,
      email,
      role: item.role,
      is_active: item.is_active ?? true,
      sort_order: item.sort_order ?? idx + 1,
    };

    if (existingRow) {
      await apiFetch(`/rest/v1/staff?id=eq.${existingRow.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      staffUpdated++;
    } else {
      await apiFetch('/rest/v1/staff', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          ...payload,
          must_change_password: true,
        }),
      });
      staffInserted++;
    }
  }

  // 3. Seed sample tasks covering all statuses + overdue (only if no active tasks exist)
  const existingTasks = await apiFetch('/rest/v1/tasks?is_deleted=eq.false&select=id&limit=1');
  let tasksInserted = 0;

  if (existingTasks.length === 0) {
    const allStaff = await apiFetch('/rest/v1/staff?is_active=eq.true&select=id,role&order=sort_order.asc');
    const nonSuperStaff = allStaff.filter((s) => s.role !== 'SUPER_ADMIN');
    const head = nonSuperStaff.find((s) => s.role === 'OFFICE_HEAD') || nonSuperStaff[0] || allStaff[0];
    const staffAssignees = nonSuperStaff.filter((s) => s.role === 'STAFF');
    const targets = staffAssignees.length > 0 ? staffAssignees : nonSuperStaff;
    if (targets.length === 0) {
      throw new Error('No assignable non-SUPER_ADMIN staff records found for sample tasks');
    }

    const sampleTemplates = [
      {
        title: 'จัดทำรายงานสรุปผลการดำเนินงานประจำเดือน',
        description: 'รวบรวมข้อมูลสถิติและสรุปผลการปฏิบัติงานของสำนักงาน',
        due_date: formatDateOffset(7),
        progress: 60,
        status: 'IN_PROGRESS',
        note: 'อยู่ระหว่างรวบรวมข้อมูลจากกลุ่มงาน',
      },
      {
        title: 'ตรวจสอบเอกสารเบิกจ่ายงบประมาณไตรมาสปัจจุบัน',
        description: 'ตรวจความถูกต้องของใบสำคัญและเอกสารแนบ',
        due_date: formatDateOffset(-3),
        progress: 40,
        status: 'BLOCKED',
        note: 'รอเอกสารยืนยันเพิ่มเติมจากหน่วยงานต้นเรื่อง',
      },
      {
        title: 'เตรียมวาระการประชุมคณะกรรมการประจำคณะ',
        description: 'จัดทำระเบียบวาระและหนังสือเชิญประชุม',
        due_date: formatDateOffset(14),
        progress: 0,
        status: 'PENDING',
        note: null,
      },
      {
        title: 'ปรับปรุงฐานข้อมูลคำสั่งแต่งตั้งคณะทำงาน',
        description: 'อัปเดตเลขที่คำสั่งและจัดเก็บสำเนาอิเล็กทรอนิกส์',
        due_date: formatDateOffset(-1),
        progress: 100,
        status: 'DONE',
        note: 'ดำเนินการจัดเก็บเรียบร้อยแล้ว',
      },
    ];

    const tasksToInsert = sampleTemplates.map((tpl, idx) => ({
      ...tpl,
      assignee_id: targets[idx % targets.length].id,
      assigner_id: head ? head.id : null,
    }));

    await apiFetch('/rest/v1/tasks', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(tasksToInsert),
    });
    tasksInserted = tasksToInsert.length;
  }

  console.log(
    `Seed summary: auth_created=${authCreated}, staff_inserted=${staffInserted}, staff_updated=${staffUpdated}, sample_tasks_inserted=${tasksInserted}`
  );
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
