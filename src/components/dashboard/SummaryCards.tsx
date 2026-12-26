import { AlertTriangle, CheckCircle2, Clock, Layers } from 'lucide-react';
import type { TaskSummary } from '../../utils/metrics';

export function SummaryCards({ summary }: { summary: TaskSummary }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-600 sm:text-sm">งานทั้งหมด</p>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-[#0F2942]">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-2xl font-bold text-[#0F2942] sm:text-3xl">{summary.total}</p>
        <p className="mt-1 text-xs text-slate-500">รอดำเนินการ {summary.pending} งาน</p>
      </article>

      <article className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-blue-900 sm:text-sm">กำลังดำเนินการ</p>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-2xl font-bold text-blue-800 sm:text-3xl">{summary.inProgress}</p>
        <p className="mt-1 text-xs text-blue-700/80">ถืออยู่ยังไม่เสร็จ {summary.activeHolding} งาน</p>
      </article>

      <article className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-emerald-900 sm:text-sm">เสร็จสิ้น</p>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-2xl font-bold text-emerald-700 sm:text-3xl">{summary.done}</p>
        <p className="mt-1 text-xs text-emerald-800/80">
          {summary.total > 0 ? `คิดเป็น ${Math.round((summary.done / summary.total) * 100)}%` : 'ยังไม่มีงาน'}
        </p>
      </article>

      <article className="rounded-2xl border border-red-200 bg-red-50/40 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-red-900 sm:text-sm">ติดปัญหา / เกินกำหนด</p>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-700">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-2xl font-bold text-red-700 sm:text-3xl">{summary.blockedOrOverdue}</p>
        <p className="mt-1 text-xs text-red-800/80">นับงานไม่ซ้ำ (ติดปัญหา {summary.blocked} / เกิน {summary.overdue})</p>
      </article>
    </div>
  );
}
