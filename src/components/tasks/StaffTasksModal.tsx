import { useEffect, useState } from 'react';
import { AlertTriangle, BellRing, Calendar, CheckCircle2, Edit3, Plus, Send } from 'lucide-react';
import { ModalDialog } from '../common/ModalDialog';
import {
  TASK_STATUS_LABELS,
  type StaffRecord,
  type TaskRecord,
  type TaskStatus,
} from '../../types/database';
import { computeTaskSummary, isTaskOverdue } from '../../utils/metrics';
import { formatThaiDate } from '../../utils/thaiDate';

const STATUS_BADGE_CLASS: Record<TaskStatus, string> = {
  PENDING: 'bg-slate-100 text-slate-700 border-slate-300',
  IN_PROGRESS: 'bg-blue-100 text-blue-800 border-blue-200',
  BLOCKED: 'bg-red-100 text-red-800 border-red-200',
  DONE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

export function StaffTasksModal({
  open,
  onClose,
  staff,
  tasks,
  todayBangkokIso,
  canManage,
  canNotifyExecutive = false,
  onAddTask,
  onEditTask,
  onNotifyExecutive,
}: {
  open: boolean;
  onClose: () => void;
  staff: StaffRecord | null;
  tasks: TaskRecord[];
  todayBangkokIso: string;
  canManage: boolean;
  canNotifyExecutive?: boolean;
  onAddTask: (staffId: string) => void;
  onEditTask: (task: TaskRecord) => void;
  onNotifyExecutive?: (
    task: TaskRecord,
    note: string,
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
}) {
  const [notifyingTaskId, setNotifyingTaskId] = useState<string | null>(null);
  const [notifyNote, setNotifyNote] = useState('');
  const [notifySending, setNotifySending] = useState(false);
  const [notifyFeedback, setNotifyFeedback] = useState<{
    taskId: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setNotifyingTaskId(null);
      setNotifyNote('');
      setNotifySending(false);
      setNotifyFeedback(null);
    }
  }, [open]);

  if (!staff) return null;

  const summary = computeTaskSummary(tasks, todayBangkokIso);
  const sortedTasks = tasks
    .filter((t) => !t.is_deleted)
    .slice()
    .sort((a, b) => {
      const aDone = a.status === 'DONE' ? 1 : 0;
      const bDone = b.status === 'DONE' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      const aOver = isTaskOverdue(a, todayBangkokIso) ? 0 : 1;
      const bOver = isTaskOverdue(b, todayBangkokIso) ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;
      return a.due_date.localeCompare(b.due_date);
    });

  const handleSendNotification = async (task: TaskRecord) => {
    if (!onNotifyExecutive) return;
    setNotifySending(true);
    setNotifyFeedback(null);
    try {
      const res = await onNotifyExecutive(task, notifyNote.trim());
      if (res.ok) {
        setNotifyFeedback({
          taskId: task.id,
          type: 'success',
          message: res.message ?? 'ส่งแจ้งเตือนผู้บริหารเรียบร้อยแล้ว',
        });
        setNotifyingTaskId(null);
        setNotifyNote('');
      } else {
        setNotifyFeedback({
          taskId: task.id,
          type: 'error',
          message: res.error ?? 'ไม่สามารถส่งแจ้งเตือนได้',
        });
      }
    } finally {
      setNotifySending(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`รายการงาน: ${staff.full_name}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[#0F2942]">
              {staff.position}
              {staff.position_level ? ` (${staff.position_level})` : ''} · {staff.unit}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              ทั้งหมด {summary.total} งาน · ถืออยู่ {summary.activeHolding} · เสร็จ {summary.done} ·
              ติดปัญหา/เกินกำหนด {summary.blockedOrOverdue}
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => onAddTask(staff.id)}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 text-sm font-semibold text-white hover:bg-[#173A5C]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>มอบหมายงานให้คนนี้</span>
            </button>
          )}
        </div>

        {sortedTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            ยังไม่มีงานที่ได้รับมอบหมาย
          </div>
        ) : (
          <div className="space-y-3">
            {sortedTasks.map((task) => {
              const overdue = isTaskOverdue(task, todayBangkokIso);
              const isNotifyOpen = notifyingTaskId === task.id;
              const taskFeedback = notifyFeedback?.taskId === task.id ? notifyFeedback : null;
              return (
                <article
                  key={task.id}
                  className={`rounded-xl border p-4 ${
                    overdue
                      ? 'border-red-300 bg-red-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE_CLASS[task.status]}`}
                        >
                          {TASK_STATUS_LABELS[task.status]}
                        </span>
                        {overdue && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            เกินกำหนด
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-base font-bold text-[#0F2942]">{task.title}</h3>
                      {task.description && (
                        <p className="mt-1 text-sm text-slate-600">{task.description}</p>
                      )}
                    </div>

                    {(canManage || (canNotifyExecutive && onNotifyExecutive)) && (
                      <div className="flex flex-wrap items-center gap-2 self-start">
                        {canNotifyExecutive && onNotifyExecutive && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotifyingTaskId(isNotifyOpen ? null : task.id);
                              setNotifyNote('');
                              setNotifyFeedback(null);
                            }}
                            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>แจ้งผู้บริหารตรวจ</span>
                          </button>
                        )}
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => onEditTask(task)}
                            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>แก้ไข / อัปเดต</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        กำหนดส่ง:{' '}
                        <strong className={overdue ? 'text-red-700' : 'text-slate-800'}>
                          {formatThaiDate(task.due_date)}
                        </strong>
                      </span>
                      <span className="font-bold text-[#0F2942]">{task.progress}%</span>
                    </div>
                    <progress
                      max={100}
                      value={task.progress}
                      aria-label={`ความคืบหน้า ${task.title}`}
                      className="task-progress"
                    />
                  </div>

                  {task.note && (
                    <p className="mt-2.5 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">
                      <strong>หมายเหตุ:</strong> {task.note}
                    </p>
                  )}

                  {taskFeedback && (
                    <div
                      role={taskFeedback.type === 'error' ? 'alert' : 'status'}
                      className={`mt-2.5 flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                        taskFeedback.type === 'success'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-red-300 bg-red-50 text-red-800'
                      }`}
                    >
                      {taskFeedback.type === 'success' && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{taskFeedback.message}</span>
                    </div>
                  )}

                  {isNotifyOpen && (
                    <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                      <label
                        htmlFor={`notify-note-${task.id}`}
                        className="block text-xs font-semibold text-amber-950"
                      >
                        ข้อความถึงผู้บริหาร (ไม่บังคับ)
                      </label>
                      <textarea
                        id={`notify-note-${task.id}`}
                        rows={2}
                        maxLength={300}
                        value={notifyNote}
                        onChange={(e) => setNotifyNote(e.target.value)}
                        placeholder="เช่น ดำเนินการเสร็จเรียบร้อยแล้ว ขอความอนุเคราะห์ตรวจสอบ"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNotifyingTaskId(null);
                            setNotifyNote('');
                          }}
                          className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          disabled={notifySending}
                          onClick={() => void handleSendNotification(task)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{notifySending ? 'กำลังส่ง...' : 'ส่งแจ้งเตือนผู้บริหาร'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
