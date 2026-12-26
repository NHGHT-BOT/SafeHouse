import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Radio,
  RefreshCw,
  Save,
} from 'lucide-react';
import { SemiCircleGauge } from '../components/dashboard/SemiCircleGauge';
import { useAuth } from '../contexts/AuthContext';
import { useTasksRealtime } from '../hooks/useTasksRealtime';
import { supabase } from '../lib/supabaseClient';
import {
  TASK_STATUS_LABELS,
  type StaffRecord,
  type TaskRecord,
  type TaskStatus,
} from '../types/database';
import {
  computeTaskSummary,
  isTaskOverdue,
  normalizeStatusAndProgress,
} from '../utils/metrics';
import { formatThaiDate, getBangkokTodayIso } from '../utils/thaiDate';

type TaskFilter = 'ALL' | 'OPEN' | 'BLOCKED' | 'DONE';

const PROGRESS_PRESETS = [0, 25, 50, 75, 100];
const STATUS_OPTIONS: TaskStatus[] = ['PENDING', 'IN_PROGRESS', 'BLOCKED', 'DONE'];

const STATUS_BADGE_CLASS: Record<TaskStatus, string> = {
  PENDING: 'bg-slate-100 text-slate-700 border-slate-300',
  IN_PROGRESS: 'bg-blue-100 text-blue-800 border-blue-200',
  BLOCKED: 'bg-red-100 text-red-800 border-red-200',
  DONE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

export interface MyTasksDemoData {
  staff: StaffRecord;
  tasks: TaskRecord[];
}

function MyTaskCard({
  task,
  todayBangkokIso,
  onSave,
}: {
  task: TaskRecord;
  todayBangkokIso: string;
  onSave: (
    taskId: string,
    progress: number,
    status: TaskStatus,
    note: string | null,
  ) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [progress, setProgress] = useState(task.progress);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [note, setNote] = useState(task.note ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const isDirty =
    progress !== task.progress ||
    status !== task.status ||
    (note.trim() || null) !== (task.note?.trim() || null);
  const overdue = isTaskOverdue(task, todayBangkokIso);

  const handleStatusChange = (nextStatus: TaskStatus) => {
    const normalized = normalizeStatusAndProgress({ status: nextStatus }, { status, progress });
    setStatus(normalized.status);
    setProgress(normalized.progress);
    setFeedback(null);
  };

  const handleProgressChange = (nextProgress: number) => {
    const normalized = normalizeStatusAndProgress({ progress: nextProgress }, { status, progress });
    setStatus(normalized.status);
    setProgress(normalized.progress);
    setFeedback(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const normalized = normalizeStatusAndProgress({ status, progress }, { status, progress });
      const res = await onSave(task.id, normalized.progress, normalized.status, note.trim() || null);
      if (!res.ok) {
        setFeedback({ type: 'error', message: res.error ?? 'บันทึกไม่สำเร็จ' });
      } else {
        setFeedback({ type: 'success', message: 'บันทึกความคืบหน้าเรียบร้อยแล้ว' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <article
      className={`overflow-hidden rounded-2xl border bg-white shadow-xs ${
        overdue ? 'border-red-300' : 'border-slate-200'
      }`}
    >
      <div className={`border-b px-5 py-4 ${overdue ? 'border-red-200 bg-red-50/60' : 'border-slate-100 bg-slate-50/60'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE_CLASS[task.status]}`}
            >
              {TASK_STATUS_LABELS[task.status]}
            </span>
            {overdue && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                เกินกำหนด
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            กำหนดส่ง:{' '}
            <strong className={overdue ? 'text-red-700' : 'text-slate-800'}>
              {formatThaiDate(task.due_date)}
            </strong>
          </span>
        </div>

        <h2 className="mt-2 text-base font-bold text-[#0F2942] sm:text-lg">{task.title}</h2>
        {task.description && <p className="mt-1 text-sm text-slate-600">{task.description}</p>}
      </div>

      <div className="space-y-4 p-5">
        {/* Status quick pills */}
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-semibold text-slate-600">สถานะงาน</legend>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={status === opt}
                onClick={() => handleStatusChange(opt)}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  status === opt
                    ? opt === 'BLOCKED'
                      ? 'border-red-600 bg-red-600 text-white'
                      : opt === 'DONE'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : opt === 'IN_PROGRESS'
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-600 bg-slate-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {TASK_STATUS_LABELS[opt]}
              </button>
            ))}
          </div>
        </fieldset>

        {/* Progress slider + quick buttons */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor={`my-task-progress-${task.id}`}
              className="text-xs font-semibold text-slate-600"
            >
              ความคืบหน้า
            </label>
            <span className="text-base font-bold text-[#0F2942]">{progress}%</span>
          </div>
          <input
            id={`my-task-progress-${task.id}`}
            type="range"
            min={0}
            max={100}
            step={5}
            value={progress}
            aria-valuetext={`${progress} เปอร์เซ็นต์`}
            onChange={(e) => handleProgressChange(Number(e.target.value))}
            style={{ '--control-value': progress } as React.CSSProperties}
            className="brand-slider"
          />
          <div className="flex flex-wrap gap-1.5">
            {PROGRESS_PRESETS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handleProgressChange(pct)}
                className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-semibold ${
                  progress === pct
                    ? 'border-[#0F2942] bg-[#0F2942] text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        {/* Note */}
        <div className="space-y-1">
          <label htmlFor={`my-task-note-${task.id}`} className="block text-xs font-semibold text-slate-600">
            หมายเหตุ / ปัญหาที่พบ
          </label>
          <textarea
            id={`my-task-note-${task.id}`}
            rows={2}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setFeedback(null);
            }}
            placeholder="ระบุรายละเอียดเพิ่มเติมหรือสาเหตุที่ติดปัญหา (ถ้ามี)"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-red-300 bg-red-50 text-red-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving || !isDirty}
            onClick={() => void handleSave()}
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors sm:w-auto ${
              isDirty
                ? 'bg-[#0F2942] text-white hover:bg-[#173A5C]'
                : 'cursor-not-allowed bg-slate-200 text-slate-500'
            }`}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'กำลังบันทึก...' : 'บันทึกความคืบหน้า'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function MyTasksPage({ demoData }: { demoData?: MyTasksDemoData }) {
  const { staff: authStaff } = useAuth();
  const isDemo = Boolean(demoData);
  const currentStaff = isDemo ? demoData!.staff : authStaff;

  const realtime = useTasksRealtime({
    enabled: !isDemo,
    channelKey: currentStaff?.id ?? 'my-tasks',
  });

  const [demoTasks, setDemoTasks] = useState<TaskRecord[]>(demoData?.tasks ?? []);
  const tasks = isDemo ? demoTasks : realtime.tasks;
  const [filter, setFilter] = useState<TaskFilter>('ALL');
  const [pageFeedback, setPageFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const todayBangkokIso = getBangkokTodayIso();

  const myTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.is_deleted && (!currentStaff || t.assignee_id === currentStaff.id),
      ),
    [tasks, currentStaff],
  );

  const summary = useMemo(
    () => computeTaskSummary(myTasks, todayBangkokIso),
    [myTasks, todayBangkokIso],
  );

  const filteredTasks = useMemo(() => {
    const base = myTasks.filter((t) => {
      if (filter === 'OPEN') return t.status !== 'DONE';
      if (filter === 'BLOCKED') return t.status === 'BLOCKED' || isTaskOverdue(t, todayBangkokIso);
      if (filter === 'DONE') return t.status === 'DONE';
      return true;
    });
    return base.slice().sort((a, b) => {
      const aDone = a.status === 'DONE' ? 1 : 0;
      const bDone = b.status === 'DONE' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      const aOver = isTaskOverdue(a, todayBangkokIso) ? 0 : 1;
      const bOver = isTaskOverdue(b, todayBangkokIso) ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;
      return a.due_date.localeCompare(b.due_date);
    });
  }, [myTasks, filter, todayBangkokIso]);

  const handleUpdateTask = async (
    taskId: string,
    progress: number,
    status: TaskStatus,
    note: string | null,
  ): Promise<{ ok: boolean; error?: string }> => {
    setPageFeedback(null);
    if (isDemo) {
      setDemoTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, progress, status, note, updated_at: new Date().toISOString() }
            : t,
        ),
      );
      setPageFeedback({ type: 'success', message: 'บันทึกความคืบหน้าเรียบร้อยแล้ว' });
      return { ok: true };
    }

    // Strictly use update_my_task RPC per security rules (no direct UPDATE policy for STAFF)
    const { error } = await supabase.rpc('update_my_task', {
      p_task_id: taskId,
      p_progress: progress,
      p_status: status,
      p_note: note,
    });

    if (error) {
      const message = 'ไม่สามารถบันทึกข้อมูลได้ กรุณาตรวจสอบสิทธิ์หรือค่าความคืบหน้า';
      setPageFeedback({ type: 'error', message });
      return { ok: false, error: message };
    }

    const previousStatus = tasks.find((t) => t.id === taskId)?.status;
    if (
      !isDemo &&
      (status === 'DONE' || status === 'BLOCKED') &&
      previousStatus !== status
    ) {
      void supabase.functions
        .invoke('notify-executives', {
          body: { task_id: taskId, mode: 'AUTO_STATUS' },
        })
        .catch(() => {
          // In-app notifications are created automatically by DB trigger
        });
    }

    setPageFeedback({ type: 'success', message: 'บันทึกความคืบหน้าเรียบร้อยแล้ว' });
    await realtime.refresh();
    return { ok: true };
  };

  if (!currentStaff) return null;

  return (
    <div className="space-y-6">
      {/* Personal header & gauge */}
      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:grid-cols-12 md:items-center">
        <div className="md:col-span-7">
          <h1 className="text-2xl font-bold text-[#0F2942]">งานของฉัน</h1>
          <p className="mt-1 text-sm text-slate-600">
            {currentStaff.full_name} · {currentStaff.position} ({currentStaff.unit})
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              <CalendarDays className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              {formatThaiDate(todayBangkokIso)}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold ${
                isDemo
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : realtime.realtimeStatus === 'SUBSCRIBED'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-slate-100 text-slate-600'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {isDemo
                ? 'โหมดตัวอย่าง UI'
                : realtime.realtimeStatus === 'SUBSCRIBED'
                  ? 'เชื่อมต่อสด (Realtime)'
                  : 'กำลังซิงก์ข้อมูล'}
            </span>
            {!isDemo && (
              <button
                type="button"
                onClick={() => void realtime.refresh()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                รีเฟรช
              </button>
            )}
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-2 text-center sm:max-w-md">
            <div className="rounded-xl bg-slate-100 p-2.5">
              <dt className="text-[11px] font-medium text-slate-600">ถืออยู่</dt>
              <dd className="text-xl font-bold text-[#0F2942]">{summary.activeHolding}</dd>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2.5">
              <dt className="text-[11px] font-medium text-emerald-700">เสร็จสิ้น</dt>
              <dd className="text-xl font-bold text-emerald-700">{summary.done}</dd>
            </div>
            <div className="rounded-xl bg-red-50 p-2.5">
              <dt className="text-[11px] font-medium text-red-700">ติดปัญหา/เกิน</dt>
              <dd className="text-xl font-bold text-red-700">{summary.blockedOrOverdue}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl bg-slate-50 p-4 md:col-span-5">
          <SemiCircleGauge
            size="lg"
            value={summary.avgProgress}
            color={summary.gaugeColor}
            label="ความคืบหน้าของฉัน"
            hasIssueOverride={summary.blockedOrOverdue > 0}
          />
        </div>
      </section>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="กรองรายการงาน">
        {(
          [
            { key: 'ALL', label: `ทั้งหมด (${summary.total})` },
            { key: 'OPEN', label: `ยังไม่เสร็จ (${summary.activeHolding})` },
            { key: 'BLOCKED', label: `ติดปัญหา/เกินกำหนด (${summary.blockedOrOverdue})` },
            { key: 'DONE', label: `เสร็จสิ้น (${summary.done})` },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={filter === item.key}
            onClick={() => setFilter(item.key)}
            className={`min-h-[40px] rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
              filter === item.key
                ? 'border-[#0F2942] bg-[#0F2942] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {pageFeedback && (
        <div
          role={pageFeedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
            pageFeedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {pageFeedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            )}
            <p>{pageFeedback.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setPageFeedback(null)}
            className="text-xs font-semibold underline"
          >
            ปิด
          </button>
        </div>
      )}

      {!isDemo && realtime.error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {realtime.error}
        </div>
      )}

      {!isDemo && realtime.loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          กำลังโหลดรายการงานของคุณ...
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          ไม่มีรายการงานในหมวดหมู่นี้
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredTasks.map((task) => (
            <MyTaskCard
              key={`${task.id}-${task.updated_at}`}
              task={task}
              todayBangkokIso={todayBangkokIso}
              onSave={handleUpdateTask}
            />
          ))}
        </div>
      )}
    </div>
  );
}
