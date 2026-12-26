import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  KeyRound,
  RefreshCw,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { ModalDialog } from '../components/common/ModalDialog';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabaseClient';
import {
  ROLE_LABELS,
  type StaffRecord,
  type StaffRole,
  type StaffWithTaskCount,
} from '../types/database';

function generateTempPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const array = new Uint32Array(length);
  crypto.getRandomValues(array);
  return Array.from(array, (n) => chars[n % chars.length]).join('');
}

async function extractFunctionError(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const body = (await ctx.json()) as { error?: string };
        if (body?.error) return body.error;
      } catch {
        // Keep fallback message
      }
    }
  }
  return fallback;
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

export function StaffManagementPage() {
  const { staff: currentStaff } = useAuth();
  const isSuperAdmin = currentStaff?.role === 'SUPER_ADMIN';
  const roleOptions: StaffRole[] = isSuperAdmin
    ? ['STAFF', 'OFFICE_HEAD', 'EXECUTIVE', 'SUPER_ADMIN']
    : ['STAFF', 'OFFICE_HEAD', 'EXECUTIVE'];

  const [rows, setRows] = useState<StaffWithTaskCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Modals state
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffWithTaskCount | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffWithTaskCount | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<StaffWithTaskCount | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create form state
  const [createForm, setCreateForm] = useState({
    full_name: '',
    position: '',
    position_level: '',
    unit: 'สำนักงานคณบดี คณะครุศาสตร์',
    email: '',
    role: 'STAFF' as StaffRole,
    temp_password: '',
    sort_order: 10,
  });

  // Edit form state
  const [editForm, setEditForm] = useState({
    full_name: '',
    position: '',
    position_level: '',
    unit: '',
    role: 'STAFF' as StaffRole,
    sort_order: 0,
  });

  // Reset password state
  const [resetPassword, setResetPassword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    const [staffRes, tasksRes] = await Promise.all([
      supabase
        .from('staff')
        .select('*')
        .order('is_active', { ascending: false })
        .order('sort_order', { ascending: true })
        .order('full_name', { ascending: true }),
      supabase.from('tasks').select('id, assignee_id').eq('is_deleted', false),
    ]);

    if (staffRes.error) {
      setLoadError('ไม่สามารถโหลดรายชื่อบุคลากรได้ กรุณาลองใหม่อีกครั้ง');
      setLoading(false);
      return;
    }

    const taskCounts = new Map<string, number>();
    if (!tasksRes.error && Array.isArray(tasksRes.data)) {
      for (const task of tasksRes.data as Array<{ id: string; assignee_id: string }>) {
        taskCounts.set(task.assignee_id, (taskCounts.get(task.assignee_id) ?? 0) + 1);
      }
    }

    const merged: StaffWithTaskCount[] = ((staffRes.data ?? []) as StaffRecord[]).map((item) => ({
      ...item,
      linked_task_count: taskCounts.get(item.id) ?? 0,
    }));

    setRows(merged);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    const active = rows.filter((r) => r.is_active).length;
    const inactive = rows.length - active;
    const pendingPw = rows.filter((r) => r.is_active && r.must_change_password).length;
    return { total: rows.length, active, inactive, pendingPw };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'ACTIVE' && !r.is_active) return false;
      if (statusFilter === 'INACTIVE' && r.is_active) return false;
      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.position.toLowerCase().includes(q) ||
        (r.position_level ?? '').toLowerCase().includes(q) ||
        r.unit.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q)
      );
    });
  }, [rows, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setCreateForm({
      full_name: '',
      position: '',
      position_level: '',
      unit: 'สำนักงานคณบดี คณะครุศาสตร์',
      email: '',
      role: 'STAFF',
      temp_password: generateTempPassword(),
      sort_order: rows.length + 1,
    });
    setCreateOpen(true);
  };

  const openEditModal = (target: StaffWithTaskCount) => {
    setEditForm({
      full_name: target.full_name,
      position: target.position,
      position_level: target.position_level ?? '',
      unit: target.unit,
      role: target.role,
      sort_order: target.sort_order,
    });
    setEditTarget(target);
  };

  const openResetModal = (target: StaffWithTaskCount) => {
    setResetPassword(generateTempPassword());
    setResetTarget(target);
  };

  const handleCreateSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke<{ staff?: StaffRecord; error?: string }>(
        'staff-admin',
        {
          body: {
            action: 'create',
            ...createForm,
          },
        },
      );

      if (error || !data?.staff) {
        const msg =
          data?.error ?? (await extractFunctionError(error, 'ไม่สามารถเพิ่มบัญชีบุคลากรได้'));
        setFeedback({ type: 'error', message: msg });
        return;
      }

      setCreateOpen(false);
      setFeedback({
        type: 'success',
        message: `เพิ่มบัญชีบุคลากร "${data.staff.full_name}" เรียบร้อยแล้ว (ระบบจะบังคับเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก)`,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke<{ staff?: StaffRecord; error?: string }>(
        'staff-admin',
        {
          body: {
            action: 'update',
            staff_id: editTarget.id,
            ...editForm,
          },
        },
      );

      if (error || !data?.staff) {
        const msg =
          data?.error ?? (await extractFunctionError(error, 'ไม่สามารถแก้ไขข้อมูลบุคลากรได้'));
        setFeedback({ type: 'error', message: msg });
        return;
      }

      setEditTarget(null);
      setFeedback({
        type: 'success',
        message: `อัปเดตข้อมูล "${data.staff.full_name}" เรียบร้อยแล้ว`,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>(
        'staff-admin',
        {
          body: {
            action: 'reset_password',
            staff_id: resetTarget.id,
            temp_password: resetPassword,
          },
        },
      );

      if (error || !data?.ok) {
        const msg =
          data?.error ?? (await extractFunctionError(error, 'ไม่สามารถรีเซ็ตรหัสผ่านได้'));
        setFeedback({ type: 'error', message: msg });
        return;
      }

      const name = resetTarget.full_name;
      setResetTarget(null);
      setFeedback({
        type: 'success',
        message: `รีเซ็ตรหัสผ่านชั่วคราวของ "${name}" เรียบร้อยแล้ว (ผู้ใช้ต้องตั้งรหัสใหม่เมื่อเข้าสู่ระบบครั้งถัดไป)`,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivateConfirm = async () => {
    if (!deactivateTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>(
        'staff-admin',
        {
          body: {
            action: 'deactivate',
            staff_id: deactivateTarget.id,
          },
        },
      );

      if (error || !data?.ok) {
        const msg =
          data?.error ?? (await extractFunctionError(error, 'ไม่สามารถระงับบัญชีบุคลากรได้'));
        setFeedback({ type: 'error', message: msg });
        return;
      }

      const name = deactivateTarget.full_name;
      setDeactivateTarget(null);
      setFeedback({
        type: 'success',
        message: `ระงับบัญชีและปิดการเข้าสู่ระบบของ "${name}" เรียบร้อยแล้ว (ข้อมูลงานย้อนหลังยังคงอยู่)`,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleReactivate = async (target: StaffWithTaskCount) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>(
        'staff-admin',
        {
          body: {
            action: 'reactivate',
            staff_id: target.id,
          },
        },
      );

      if (error || !data?.ok) {
        const msg =
          data?.error ?? (await extractFunctionError(error, 'ไม่สามารถเปิดใช้งานบัญชีได้'));
        setFeedback({ type: 'error', message: msg });
        return;
      }

      setFeedback({
        type: 'success',
        message: `เปิดใช้งานบัญชี "${target.full_name}" อีกครั้งเรียบร้อยแล้ว`,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-[#0F2942]">
            <Users className="h-6 w-6 text-blue-700" aria-hidden="true" />
            <span>จัดการบุคลากร</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            เพิ่มบัญชี แก้ไขข้อมูล รีเซ็ตรหัสผ่านชั่วคราว และระงับบัญชีผู้ใช้งาน (เฉพาะผู้ดูแลระบบสูงสุดและหัวหน้าสำนักงานคณบดี)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>รีเฟรช</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173A5C]"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>เพิ่มบุคลากร</span>
          </button>
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            )}
            <p>{feedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Summary stat cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">บุคลากรทั้งหมด</p>
          <p className="mt-1 text-2xl font-bold text-[#0F2942]">{counts.total} คน</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">ใช้งานอยู่</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{counts.active} คน</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">รอเปลี่ยนรหัสครั้งแรก</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{counts.pendingPw} คน</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">ระงับการใช้งาน</p>
          <p className="mt-1 text-2xl font-bold text-slate-600">{counts.inactive} คน</p>
        </div>
      </div>

      {/* Search and filter */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <search className="border-b border-slate-200 bg-slate-50/70 p-4">
          <form
            onSubmit={(e) => e.preventDefault()}
            className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
          >
            <div className="relative flex-1 max-w-md">
              <label htmlFor="staff-search" className="sr-only">
                ค้นหาบุคลากร
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="staff-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อ ตำแหน่ง หน่วยงาน หรืออีเมล"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>

            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="sr-only">กรองตามสถานะบัญชี</legend>
              {(
                [
                  { value: 'ALL', label: 'ทั้งหมด' },
                  { value: 'ACTIVE', label: 'ใช้งานอยู่' },
                  { value: 'INACTIVE', label: 'ระงับแล้ว' },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.value}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                    statusFilter === opt.value
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="status_filter"
                    value={opt.value}
                    checked={statusFilter === opt.value}
                    onChange={() => setStatusFilter(opt.value)}
                    className="accent-blue-700"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </fieldset>
          </form>
        </search>

        {loadError && (
          <div role="alert" className="p-6 text-center text-sm text-red-700">
            {loadError}
          </div>
        )}

        {!loadError && loading && (
          <div className="p-8 text-center text-sm text-slate-500">กำลังโหลดข้อมูลบุคลากร...</div>
        )}

        {!loadError && !loading && filteredRows.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500">ไม่พบข้อมูลบุคลากรตามเงื่อนไข</div>
        )}

        {!loadError && !loading && filteredRows.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="staff-table-caption"
            className="responsive-table-wrapper p-3 sm:p-0"
          >
            <table className="responsive-table text-left text-sm">
              <caption id="staff-table-caption" className="sr-only">
                รายชื่อบุคลากรและสถานะบัญชีในระบบ
              </caption>
              <thead className="bg-slate-100 text-xs font-bold uppercase text-slate-600">
                <tr>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3.5">
                    ชื่อ-สกุล
                  </th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3.5">
                    ตำแหน่ง / หน่วยงาน
                  </th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3.5">
                    บทบาท
                  </th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3.5">
                    งานที่ผูกอยู่
                  </th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3.5">
                    สถานะ
                  </th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3.5 text-right">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((person) => {
                  const isSelf = currentStaff?.id === person.id;
                  const canManageRow = isSuperAdmin || person.role !== 'SUPER_ADMIN';
                  return (
                    <tr
                      key={person.id}
                      className={person.is_active ? 'bg-white hover:bg-slate-50/80' : 'bg-slate-50 text-slate-500'}
                    >
                      <th scope="row" className="px-4 py-3.5 font-semibold text-[#0F2942]">
                        <div>
                          <p className={person.is_active ? 'text-[#0F2942]' : 'text-slate-500'}>
                            {person.full_name}
                            {isSelf && (
                              <span className="ml-2 inline-block rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                                คุณ
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs font-normal text-slate-500">{person.email}</p>
                        </div>
                      </th>
                      <td data-label="ตำแหน่ง / หน่วยงาน" className="px-4 py-3.5">
                        <div className="text-right sm:text-left">
                          <p className="font-medium text-slate-800">
                            {person.position}
                            {person.position_level ? ` (${person.position_level})` : ''}
                          </p>
                          <p className="text-xs text-slate-500">{person.unit}</p>
                        </div>
                      </td>
                      <td data-label="บทบาท" className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                            person.role === 'SUPER_ADMIN'
                              ? 'bg-indigo-100 text-indigo-900'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {ROLE_LABELS[person.role]}
                        </span>
                      </td>
                      <td data-label="งานที่ผูกอยู่" className="px-4 py-3.5 font-semibold text-slate-700">
                        {person.role === 'SUPER_ADMIN' ? '-' : `${person.linked_task_count} งาน`}
                      </td>
                      <td data-label="สถานะ" className="px-4 py-3.5">
                        <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                          {person.is_active ? (
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                              ใช้งานอยู่
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              ระงับแล้ว
                            </span>
                          )}
                          {person.is_active && person.must_change_password && (
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                              รอเปลี่ยนรหัส
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label="จัดการ" className="px-4 py-3.5">
                        {canManageRow ? (
                          <div className="flex flex-wrap items-center justify-start gap-1.5 sm:justify-end">
                            <button
                              type="button"
                              onClick={() => openEditModal(person)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>แก้ไข</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openResetModal(person)}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>รีเซ็ตรหัส</span>
                            </button>
                            {person.is_active ? (
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => setDeactivateTarget(person)}
                                title={isSelf ? 'ไม่สามารถระงับบัญชีของตนเองได้' : undefined}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>ระงับ</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleReactivate(person)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>เปิดใช้งาน</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex justify-start sm:justify-end">
                            <span className="inline-flex rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                              จัดการได้เฉพาะ Super Admin
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal: Create staff */}
      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="เพิ่มบัญชีบุคลากรใหม่">
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="create-name" className="block text-sm font-semibold text-slate-700">
              ชื่อ-สกุล <span className="text-red-600">*</span>
            </label>
            <input
              id="create-name"
              type="text"
              autoComplete="name"
              required
              autoFocus
              value={createForm.full_name}
              onChange={(e) => setCreateForm((f) => ({ ...f, full_name: e.target.value }))}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="create-position" className="block text-sm font-semibold text-slate-700">
                ตำแหน่ง <span className="text-red-600">*</span>
              </label>
              <input
                id="create-position"
                type="text"
                required
                value={createForm.position}
                onChange={(e) => setCreateForm((f) => ({ ...f, position: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="create-level" className="block text-sm font-semibold text-slate-700">
                ระดับตำแหน่ง
              </label>
              <input
                id="create-level"
                type="text"
                value={createForm.position_level}
                onChange={(e) => setCreateForm((f) => ({ ...f, position_level: e.target.value }))}
                placeholder="เช่น ปฏิบัติการ, ชำนาญการ"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="create-unit" className="block text-sm font-semibold text-slate-700">
              หน่วยงาน <span className="text-red-600">*</span>
            </label>
            <input
              id="create-unit"
              type="text"
              required
              value={createForm.unit}
              onChange={(e) => setCreateForm((f) => ({ ...f, unit: e.target.value }))}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="create-email" className="block text-sm font-semibold text-slate-700">
              อีเมล (สำหรับเข้าสู่ระบบ) <span className="text-red-600">*</span>
            </label>
            <input
              id="create-email"
              type="email"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              required
              value={createForm.email}
              onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-700">
              บทบาทในระบบ <span className="text-red-600">*</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {roleOptions.map((r) => (
                <label
                  key={r}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                    createForm.role === r
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="create_role"
                    value={r}
                    checked={createForm.role === r}
                    onChange={() => setCreateForm((f) => ({ ...f, role: r }))}
                    className="accent-blue-700"
                  />
                  <span>{ROLE_LABELS[r]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1">
            <label htmlFor="create-temp-pw" className="block text-sm font-semibold text-slate-700">
              รหัสผ่านชั่วคราว (อย่างน้อย 8 ตัวอักษร) <span className="text-red-600">*</span>
            </label>
            <div className="flex gap-2">
              <input
                id="create-temp-pw"
                type="text"
                required
                minLength={8}
                value={createForm.temp_password}
                onChange={(e) => setCreateForm((f) => ({ ...f, temp_password: e.target.value }))}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => setCreateForm((f) => ({ ...f, temp_password: generateTempPassword() }))}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                สุ่มใหม่
              </button>
            </div>
            <p className="text-xs text-slate-500">
              กรุณาแจ้งรหัสผ่านชั่วคราวนี้ให้บุคลากรอย่างปลอดภัย ระบบจะบังคับเปลี่ยนทันทีเมื่อเข้าสู่ระบบครั้งแรก
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-[#0F2942] px-4 text-sm font-semibold text-white hover:bg-[#173A5C] disabled:opacity-60"
            >
              {submitting ? 'กำลังสร้างบัญชี...' : 'สร้างบัญชีบุคลากร'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Edit staff */}
      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="แก้ไขข้อมูลบุคลากร"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="edit-name" className="block text-sm font-semibold text-slate-700">
              ชื่อ-สกุล <span className="text-red-600">*</span>
            </label>
            <input
              id="edit-name"
              type="text"
              required
              autoFocus
              value={editForm.full_name}
              onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="edit-position" className="block text-sm font-semibold text-slate-700">
                ตำแหน่ง <span className="text-red-600">*</span>
              </label>
              <input
                id="edit-position"
                type="text"
                required
                value={editForm.position}
                onChange={(e) => setEditForm((f) => ({ ...f, position: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-level" className="block text-sm font-semibold text-slate-700">
                ระดับตำแหน่ง
              </label>
              <input
                id="edit-level"
                type="text"
                value={editForm.position_level}
                onChange={(e) => setEditForm((f) => ({ ...f, position_level: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="edit-unit" className="block text-sm font-semibold text-slate-700">
                หน่วยงาน <span className="text-red-600">*</span>
              </label>
              <input
                id="edit-unit"
                type="text"
                required
                value={editForm.unit}
                onChange={(e) => setEditForm((f) => ({ ...f, unit: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-sort" className="block text-sm font-semibold text-slate-700">
                ลำดับแสดงผล
              </label>
              <input
                id="edit-sort"
                type="number"
                value={editForm.sort_order}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, sort_order: Number(e.target.value) || 0 }))
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
              />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-700">บทบาทในระบบ</legend>
            <div className="flex flex-wrap gap-2">
              {roleOptions.map((r) => {
                const disabledSelf = editTarget?.id === currentStaff?.id && r !== currentStaff?.role;
                return (
                  <label
                    key={r}
                    className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                      disabledSelf
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                        : editForm.role === r
                          ? 'cursor-pointer border-blue-600 bg-blue-50 text-blue-900'
                          : 'cursor-pointer border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="edit_role"
                      value={r}
                      disabled={disabledSelf}
                      checked={editForm.role === r}
                      onChange={() => setEditForm((f) => ({ ...f, role: r }))}
                      className="accent-blue-700"
                    />
                    <span>{ROLE_LABELS[r]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Reset password */}
      <ModalDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="รีเซ็ตรหัสผ่านชั่วคราว"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleResetSubmit} className="space-y-4">
          <p className="text-sm text-slate-700">
            กำลังรีเซ็ตรหัสผ่านให้กับ{' '}
            <strong className="text-[#0F2942]">{resetTarget?.full_name}</strong> ({resetTarget?.email})
          </p>

          <div className="space-y-1">
            <label htmlFor="reset-temp-pw" className="block text-sm font-semibold text-slate-700">
              รหัสผ่านชั่วคราวใหม่ <span className="text-red-600">*</span>
            </label>
            <div className="flex gap-2">
              <input
                id="reset-temp-pw"
                type="text"
                required
                autoFocus
                minLength={8}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => setResetPassword(generateTempPassword())}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                สุ่มใหม่
              </button>
            </div>
            <p className="text-xs text-slate-500">
              หลังรีเซ็ต ผู้ใช้จะถูกบังคับให้ตั้งรหัสผ่านใหม่ทันทีเมื่อเข้าสู่ระบบครั้งถัดไป
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {submitting ? 'กำลังรีเซ็ต...' : 'ยืนยันรีเซ็ตรหัสผ่าน'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Confirm Modal: Deactivate (soft delete + ban auth) */}
      <ModalDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title="ยืนยันการระงับบัญชีบุคลากร"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <div>
              <p className="font-bold">คุณต้องการระงับการใช้งานบัญชีนี้ใช่หรือไม่?</p>
              <p className="mt-1">
                ชื่อ: <strong>{deactivateTarget?.full_name}</strong>
              </p>
              <p>อีเมล: {deactivateTarget?.email}</p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950">
            <p className="font-semibold">
              จำนวนงานที่ผูกอยู่กับบุคลากรคนนี้:{' '}
              <span className="text-lg font-bold text-red-700">
                {deactivateTarget?.linked_task_count ?? 0} งาน
              </span>
            </p>
            <p className="mt-1 text-xs text-amber-900">
              ระบบจะทำการปิดใช้งานแบบ Soft Delete (<code>is_active = false</code>) และระงับการเข้าสู่ระบบ
              โดยประวัติงานและรายงานย้อนหลังทั้งหมดจะยังคงถูกเก็บไว้อย่างครบถ้วน
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              autoFocus
              onClick={() => setDeactivateTarget(null)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleDeactivateConfirm()}
              className="min-h-[44px] rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
            >
              {submitting ? 'กำลังระงับบัญชี...' : 'ยืนยันระงับบัญชี'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
