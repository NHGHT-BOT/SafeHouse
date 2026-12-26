import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Plus,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { SemiCircleGauge } from '../components/dashboard/SemiCircleGauge';
import { StaffCardGrid } from '../components/dashboard/StaffCardGrid';
import { StaffComparisonChart } from '../components/dashboard/StaffComparisonChart';
import { SummaryCards } from '../components/dashboard/SummaryCards';
import { StaffTasksModal } from '../components/tasks/StaffTasksModal';
import { TaskFormModal, type TaskFormPayload } from '../components/tasks/TaskFormModal';
import { useAuth } from '../contexts/AuthContext';
import { useTasksRealtime } from '../hooks/useTasksRealtime';
import { supabase } from '../lib/supabaseClient';
import type { StaffRecord, StaffRole, TaskRecord } from '../types/database';
import { computeDashboardMetrics } from '../utils/metrics';
import { formatThaiDate } from '../utils/thaiDate';

export interface DashboardDemoData {
  role: StaffRole;
  staffId: string;
  staffList: StaffRecord[];
  tasks: TaskRecord[];
}

export function DashboardPage({ demoData }: { demoData?: DashboardDemoData }) {
  const { staff: authStaff } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDemo = Boolean(demoData);

  const realtime = useTasksRealtime({
    enabled: !isDemo,
    channelKey: authStaff?.id ?? 'dashboard',
  });

  const [demoTasks, setDemoTasks] = useState<TaskRecord[]>(demoData?.tasks ?? []);
  const staffList = isDemo ? (demoData?.staffList ?? []) : realtime.staffList;
  const tasks = isDemo ? demoTasks : realtime.tasks;
  const activeRole = isDemo ? demoData!.role : (authStaff?.role ?? 'EXECUTIVE');
  const activeStaffId = isDemo ? demoData!.staffId : (authStaff?.id ?? null);
  const canManage =
    activeRole === 'OFFICE_HEAD' ||
    activeRole === 'EXECUTIVE' ||
    activeRole === 'SUPER_ADMIN';
  const canNotifyExecutive =
    activeRole === 'OFFICE_HEAD' || activeRole === 'SUPER_ADMIN';

  const [selectedStaff, setSelectedStaff] = useState<StaffRecord | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [defaultAssigneeId, setDefaultAssigneeId] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Auto-open the assignee's task modal when arriving from a notification (?taskId=...)
  useEffect(() => {
    const taskIdParam = searchParams.get('taskId');
    if (!taskIdParam || tasks.length === 0 || staffList.length === 0) return;
    const targetTask = tasks.find((t) => !t.is_deleted && t.id === taskIdParam);
    if (!targetTask) return;
    const targetStaff = staffList.find((s) => s.id === targetTask.assignee_id);
    if (targetStaff) {
      setSelectedStaff(targetStaff);
      const next = new URLSearchParams(searchParams);
      next.delete('taskId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, tasks, staffList]);

  const metrics = useMemo(
    () => computeDashboardMetrics(staffList, tasks, { includeInactive: false }),
    [staffList, tasks],
  );

  const selectedStaffTasks = useMemo(
    () =>
      selectedStaff
        ? tasks.filter((t) => !t.is_deleted && t.assignee_id === selectedStaff.id)
        : [],
    [selectedStaff, tasks],
  );

  const canManageSelectedStaff =
    activeRole === 'EXECUTIVE' ||
    activeRole === 'SUPER_ADMIN' ||
    (activeRole === 'OFFICE_HEAD' &&
      selectedStaff?.role !== 'EXECUTIVE' &&
      selectedStaff?.role !== 'SUPER_ADMIN');

  const openCreateTask = (assigneeId?: string) => {
    setEditingTask(null);
    setDefaultAssigneeId(assigneeId);
    setTaskModalOpen(true);
  };

  const openEditTask = (task: TaskRecord) => {
    setEditingTask(task);
    setDefaultAssigneeId(task.assignee_id);
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (
    payload: TaskFormPayload,
  ): Promise<{ ok: boolean; error?: string }> => {
    setFeedback(null);
    if (isDemo) {
      const nowIso = new Date().toISOString();
      if (payload.id) {
        setDemoTasks((prev) =>
          prev.map((t) =>
            t.id === payload.id
              ? { ...t, ...payload, updated_at: nowIso }
              : t,
          ),
        );
        setFeedback({ type: 'success', message: 'อัปเดตงานในโหมดตัวอย่างเรียบร้อยแล้ว' });
      } else {
        setDemoTasks((prev) => [
          {
            id: `demo-new-${Date.now()}`,
            title: payload.title,
            description: payload.description,
            assignee_id: payload.assignee_id,
            assigner_id: activeStaffId,
            due_date: payload.due_date,
            progress: payload.progress,
            status: payload.status,
            note: payload.note,
            is_deleted: false,
            created_at: nowIso,
            updated_at: nowIso,
          },
          ...prev,
        ]);
        setFeedback({ type: 'success', message: 'เพิ่มงานใหม่ในโหมดตัวอย่างเรียบร้อยแล้ว' });
      }
      return { ok: true };
    }

    let savedTaskId: string | null = payload.id ?? null;

    if (payload.id) {
      const { error } = await supabase
        .from('tasks')
        .update({
          title: payload.title,
          description: payload.description,
          assignee_id: payload.assignee_id,
          due_date: payload.due_date,
          progress: payload.progress,
          status: payload.status,
          note: payload.note,
        })
        .eq('id', payload.id);

      if (error) {
        return { ok: false, error: 'ไม่สามารถแก้ไขงานได้ กรุณาตรวจสอบสิทธิ์และข้อมูล' };
      }
      setFeedback({ type: 'success', message: 'บันทึกการแก้ไขงานเรียบร้อยแล้ว' });
    } else {
      const { data: inserted, error } = await supabase
        .from('tasks')
        .insert({
          title: payload.title,
          description: payload.description,
          assignee_id: payload.assignee_id,
          assigner_id: activeStaffId,
          due_date: payload.due_date,
          progress: payload.progress,
          status: payload.status,
          note: payload.note,
        })
        .select('id')
        .single();

      if (error) {
        return { ok: false, error: 'ไม่สามารถสร้างงานใหม่ได้ กรุณาตรวจสอบสิทธิ์และข้อมูล' };
      }
      savedTaskId = inserted?.id ?? null;
      setFeedback({ type: 'success', message: 'มอบหมายงานใหม่เรียบร้อยแล้ว' });
    }

    // Fire-and-forget external Email/LINE delivery when OFFICE_HEAD or SUPER_ADMIN creates/updates a task to DONE or BLOCKED
    if (
      (activeRole === 'OFFICE_HEAD' || activeRole === 'SUPER_ADMIN') &&
      savedTaskId &&
      (payload.status === 'DONE' || payload.status === 'BLOCKED')
    ) {
      const previousStatus = payload.id
        ? tasks.find((t) => t.id === payload.id)?.status
        : undefined;
      if (!payload.id || previousStatus !== payload.status) {
        void supabase.functions
          .invoke('notify-executives', {
            body: { task_id: savedTaskId, mode: 'AUTO_STATUS' },
          })
          .catch(() => {
            // In-app notifications are already created by DB trigger
          });
      }
    }

    await realtime.refresh();
    return { ok: true };
  };

  const handleDeleteTask = async (taskId: string): Promise<{ ok: boolean; error?: string }> => {
    setFeedback(null);
    if (isDemo) {
      setDemoTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, is_deleted: true } : t)),
      );
      setFeedback({ type: 'success', message: 'ลบงานในโหมดตัวอย่างเรียบร้อยแล้ว' });
      return { ok: true };
    }

    const { error } = await supabase
      .from('tasks')
      .update({ is_deleted: true })
      .eq('id', taskId);

    if (error) {
      return { ok: false, error: 'ไม่สามารถลบงานได้' };
    }

    setFeedback({ type: 'success', message: 'ลบงานเรียบร้อยแล้ว (เก็บประวัติไว้ในระบบ)' });
    await realtime.refresh();
    return { ok: true };
  };

  const handleNotifyExecutive = async (
    task: TaskRecord,
    note: string,
  ): Promise<{ ok: boolean; error?: string; message?: string }> => {
    if (isDemo) {
      return { ok: true, message: 'จำลองการส่งแจ้งเตือนผู้บริหารเรียบร้อยแล้ว' };
    }

    const { data, error } = await supabase.functions.invoke('notify-executives', {
      body: {
        task_id: task.id,
        mode: 'MANUAL_REVIEW',
        note: note || undefined,
      },
    });

    if (error) {
      return { ok: false, error: 'ไม่สามารถส่งแจ้งเตือนผู้บริหารได้ กรุณาลองใหม่อีกครั้ง' };
    }

    const resData = (data ?? {}) as {
      in_app_count?: number;
      email_sent?: boolean;
      line_sent?: boolean;
    };
    const channels: string[] = ['แจ้งเตือนในเว็บ'];
    if (resData.email_sent) channels.push('อีเมล');
    if (resData.line_sent) channels.push('LINE');

    return {
      ok: true,
      message: `ส่งแจ้งเตือนผู้บริหารเรียบร้อยแล้ว (${channels.join(' · ')})`,
    };
  };

  const liveBadge = isDemo
    ? { text: 'โหมดตัวอย่าง UI', cls: 'border-amber-300 bg-amber-50 text-amber-800' }
    : realtime.realtimeStatus === 'SUBSCRIBED'
      ? { text: 'เชื่อมต่อสด (Realtime)', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800' }
      : realtime.realtimeStatus === 'CONNECTING'
        ? { text: 'กำลังเชื่อมต่อสด...', cls: 'border-blue-200 bg-blue-50 text-blue-800' }
        : { text: 'โหมดรีเฟรชเอง', cls: 'border-slate-300 bg-slate-100 text-slate-600' };

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2942]">ภาพรวมการปฏิบัติงานสำนักงานคณบดี</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              <CalendarDays className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              ข้อมูล ณ วันที่ {formatThaiDate(metrics.todayBangkokIso)}
            </span>
            <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold ${liveBadge.cls}`}>
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {liveBadge.text}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDemo && (
            <button
              type="button"
              onClick={() => void realtime.refresh()}
              disabled={realtime.loading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${realtime.loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>รีเฟรช</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => openCreateTask()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F2942] px-4 text-sm font-semibold text-white hover:bg-[#173A5C]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>มอบหมายงานใหม่</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2">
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
            className="text-xs font-semibold underline"
          >
            ปิด
          </button>
        </div>
      )}

      {!isDemo && realtime.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          {realtime.error}
        </div>
      )}

      {/* Top section: Overall Semi-circle Gauge + 4 KPI Summary Cards */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
          <h2 className="mb-2 text-sm font-bold text-slate-600">ความคืบหน้าภาพรวมสำนักงาน</h2>
          <SemiCircleGauge
            size="lg"
            value={metrics.overview.avgProgress}
            color={metrics.overview.gaugeColor}
            hasIssueOverride={metrics.overview.blockedOrOverdue > 0}
          />
          <p className="mt-2 text-center text-xs text-slate-500">
            คำนวณจากบุคลากรที่เปิดใช้งาน {metrics.perStaff.length} คน
          </p>
        </div>

        <div className="flex flex-col justify-center lg:col-span-8">
          <SummaryCards summary={metrics.overview} />
        </div>
      </section>

      {/* Middle section: Comparison Bar Chart */}
      <StaffComparisonChart
        items={metrics.perStaff}
        onSelectStaff={(person) => setSelectedStaff(person)}
      />

      {/* Bottom section: 4-Column Responsive Staff Card Grid */}
      <StaffCardGrid
        items={metrics.perStaff}
        onSelectStaff={(person) => setSelectedStaff(person)}
      />

      {/* Modals */}
      <StaffTasksModal
        open={Boolean(selectedStaff)}
        onClose={() => setSelectedStaff(null)}
        staff={selectedStaff}
        tasks={selectedStaffTasks}
        todayBangkokIso={metrics.todayBangkokIso}
        canManage={canManageSelectedStaff}
        canNotifyExecutive={canNotifyExecutive}
        onAddTask={(staffId) => openCreateTask(staffId)}
        onEditTask={(task) => openEditTask(task)}
        onNotifyExecutive={handleNotifyExecutive}
      />

      {canManage && (
        <TaskFormModal
          open={taskModalOpen}
          onClose={() => setTaskModalOpen(false)}
          staffList={staffList}
          actorRole={activeRole}
          initialTask={editingTask}
          defaultAssigneeId={defaultAssigneeId}
          onSave={handleSaveTask}
          onDelete={handleDeleteTask}
        />
      )}
    </div>
  );
}
