import { AlertTriangle, ClipboardList, Mail } from 'lucide-react';
import type { StaffRecord } from '../../types/database';
import type { StaffMetrics } from '../../utils/metrics';
import { SemiCircleGauge } from './SemiCircleGauge';

export function StaffCardGrid({
  items,
  onSelectStaff,
}: {
  items: StaffMetrics[];
  onSelectStaff: (staff: StaffRecord) => void;
}) {
  return (
    <section aria-labelledby="staff-grid-heading" className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="staff-grid-heading" className="text-lg font-bold text-[#0F2942]">
          ภาพรวมบุคลากรรายบุคคล ({items.length} คน)
        </h2>
        <p className="text-xs text-slate-500">แสดงเฉพาะบุคลากรที่เปิดใช้งาน</p>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          ยังไม่มีข้อมูลบุคลากรที่เปิดใช้งาน
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map(({ staff, summary }) => (
            <article
              key={staff.id}
              className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-md"
            >
              <div>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-[#0F2942]">{staff.full_name}</h3>
                  <p className="truncate text-xs font-medium text-slate-700">
                    {staff.position}
                    {staff.position_level ? ` (${staff.position_level})` : ''}
                  </p>
                  <p className="truncate text-xs text-slate-500">{staff.unit}</p>
                  <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate-500">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="truncate">{staff.email}</span>
                  </p>
                </div>

                <div className="my-3 flex flex-col items-center justify-center rounded-xl bg-slate-50 py-2.5">
                  <SemiCircleGauge
                    size="sm"
                    value={summary.avgProgress}
                    color={summary.gaugeColor}
                    hasIssueOverride={summary.blockedOrOverdue > 0}
                  />
                  {summary.overdue > 0 && (
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      เกินกำหนด {summary.overdue} งาน
                    </span>
                  )}
                </div>

                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-100/80 px-2 py-1.5">
                    <dt className="text-[11px] text-slate-500">ถืออยู่</dt>
                    <dd className="text-sm font-bold text-[#0F2942]">{summary.activeHolding}</dd>
                  </div>
                  <div className="rounded-lg bg-emerald-50 px-2 py-1.5">
                    <dt className="text-[11px] text-emerald-700">เสร็จ</dt>
                    <dd className="text-sm font-bold text-emerald-700">{summary.done}</dd>
                  </div>
                  <div className="rounded-lg bg-red-50 px-2 py-1.5">
                    <dt className="text-[11px] text-red-700">ติดปัญหา</dt>
                    <dd className="text-sm font-bold text-red-700">{summary.blocked}</dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={() => onSelectStaff(staff)}
                className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#0F2942]/20 bg-[#0F2942]/5 px-3 text-sm font-semibold text-[#0F2942] transition-colors hover:bg-[#0F2942] hover:text-white"
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>ดูรายการงาน</span>
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
