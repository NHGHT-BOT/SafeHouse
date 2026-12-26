import React, { useEffect, useState } from 'react';
import { AlertCircle, Trash2 } from 'lucide-react';
import { ModalDialog } from '../common/ModalDialog';
import {
  TASK_STATUS_LABELS,
  type StaffRecord,
  type StaffRole,
  type TaskRecord,
  type TaskStatus,
} from '../../types/database';
import { normalizeStatusAndProgress } from '../../utils/metrics';
import { addDaysToIso, getBangkokTodayIso, getEndOfMonthIso } from '../../utils/thaiDate';

export interface TaskFormPayload {
  id?: string;
  title: string;
  description: string | null;
  assignee_id: string;
  due_date: string;
  progress: number;
  status: TaskStatus;
  note: string | null;
}

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  staffList: StaffRecord[];
  actorRole: StaffRole;
  initialTask?: TaskRecord | null;
  defaultAssigneeId?: string;
  onSave: (payload: TaskFormPayload) => Promise<{ ok: boolean; error?: string }>;
  onDelete?: (taskId: string) => Promise<{ ok: boolean; error?: string }>;
}

const PROGRESS_PRESETS = [0, 25, 50, 75, 100];
const STATUS_OPTIONS: TaskStatus[] = ['PENDING', 'IN_PROGRESS', 'BLOCKED', 'DONE'];

export function TaskFormModal({
  open,
  onClose,
  staffList,
  actorRole,
  initialTask,
  defaultAssigneeId,
  onSave,
  onDelete,
}: TaskFormModalProps) {
  const activeStaff = staffList.filter(
    (s) =>
      s.is_active &&
      s.role !== 'SUPER_ADMIN' &&
      (actorRole === 'EXECUTIVE' || actorRole === 'SUPER_ADMIN' || s.role !== 'EXECUTIVE'),
  );
  const todayIso = getBangkokTodayIso();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState(addDaysToIso(todayIso, 7));
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<TaskStatus>('PENDING');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setConfirmDelete(false);
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description ?? '');
      setAssigneeId(initialTask.assignee_id);
      setDueDate(initialTask.due_date);
      setProgress(initialTask.progress);
      setStatus(initialTask.status);
      setNote(initialTask.note ?? '');
    } else {
      const allowedDefault =
        defaultAssigneeId && activeStaff.some((s) => s.id === defaultAssigneeId)
          ? defaultAssigneeId
          : '';
      setTitle('');
      setDescription('');
      setAssigneeId(allowedDefault || activeStaff[0]?.id || '');
      setDueDate(addDaysToIso(todayIso, 7));
      setProgress(0);
      setStatus('PENDING');
      setNote('');
    }
  }, [open, initialTask, defaultAssigneeId, todayIso, actorRole]);

  const handleStatusChange = (nextStatus: TaskStatus) => {
    const normalized = normalizeStatusAndProgress({ status: nextStatus }, { status, progress });
    setStatus(normalized.status);
    setProgress(normalized.progress);
  };

  const handleProgressChange = (nextProgress: number) => {
    const normalized = normalizeStatusAndProgress({ progress: nextProgress }, { status, progress });
    setStatus(normalized.status);
    setProgress(normalized.progress);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !assigneeId || !dueDate) {
      setErrorMsg('กรุณากรอกชื่องาน ผู้รับผิดชอบ และกำหนดส่งให้ครบถ้วน');
      return;
    }

    setSubmitting(true);
    try {
      const normalized = normalizeStatusAndProgress({ status, progress }, { status, progress });
      const res = await onSave({
        id: initialTask?.id,
        title: title.trim(),
        description: description.trim() || null,
        assignee_id: assigneeId,
        due_date: dueDate,
        progress: normalized.progress,
        status: normalized.status,
        note: note.trim() || null,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? 'ไม่สามารถบันทึกงานได้');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSoftDelete = async () => {
    if (!initialTask || !onDelete) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onDelete(initialTask.id);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'ไม่สามารถลบงานได้');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={initialTask ? 'แก้ไข / อัปเดตงาน' : 'มอบหมายงานใหม่'}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <p>{errorMsg}</p>
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="task-title" className="block text-sm font-semibold text-slate-700">
            ชื่องาน <span className="text-red-600">*</span>
          </label>
          <input
            id="task-title"
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ระบุชื่องานที่มอบหมาย"
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="task-assignee" className="block text-sm font-semibold text-slate-700">
            ผู้รับผิดชอบ <span className="text-red-600">*</span>
          </label>
          <select
            id="task-assignee"
            required
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900"
          >
            <option value="" disabled>
              -- เลือกผู้รับผิดชอบ --
            </option>
            {activeStaff.map((person) => (
              <option key={person.id} value={person.id}>
                {person.full_name} ({person.position})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label htmlFor="task-due-date" className="block text-sm font-semibold text-slate-700">
            กำหนดส่ง <span className="text-red-600">*</span>
          </label>
          <input
            id="task-due-date"
            type="date"
            required
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-slate-900"
          />
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: '+3 วัน', value: addDaysToIso(todayIso, 3) },
              { label: '+7 วัน', value: addDaysToIso(todayIso, 7) },
              { label: '+14 วัน', value: addDaysToIso(todayIso, 14) },
              { label: 'สิ้นเดือน', value: getEndOfMonthIso(todayIso) },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setDueDate(preset.value)}
                className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                  dueDate === preset.value
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-slate-700">สถานะงาน</legend>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={status === opt}
                onClick={() => handleStatusChange(opt)}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold transition-colors sm:text-sm ${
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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="task-progress-range" className="text-sm font-semibold text-slate-700">
              ความคืบหน้า
            </label>
            <span className="text-sm font-bold text-[#0F2942]">{progress}%</span>
          </div>
          <input
            id="task-progress-range"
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
                className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-semibold ${
                  progress === pct
                    ? 'border-[#0F2942] bg-[#0F2942] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="task-desc" className="block text-sm font-semibold text-slate-700">
            รายละเอียดงาน (ไม่บังคับ)
          </label>
          <textarea
            id="task-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="task-note" className="block text-sm font-semibold text-slate-700">
            หมายเหตุ / ปัญหาที่พบ (ไม่บังคับ)
          </label>
          <textarea
            id="task-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900"
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {initialTask && onDelete && (
              confirmDelete ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSoftDelete()}
                    className="min-h-[40px] rounded-xl bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                  >
                    ยืนยันลบงาน
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                  >
                    ไม่ลบ
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>ลบงาน</span>
                </button>
              )
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-[#0F2942] px-5 text-sm font-semibold text-white hover:bg-[#173A5C] disabled:opacity-60"
            >
              {submitting ? 'กำลังบันทึก...' : initialTask ? 'บันทึกการแก้ไข' : 'สร้างงานใหม่'}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
