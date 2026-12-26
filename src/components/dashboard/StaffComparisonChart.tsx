import { useMemo, useState } from 'react';
import { BarChart3, ChevronRight } from 'lucide-react';
import type { GaugeColor, StaffRecord } from '../../types/database';
import type { StaffMetrics } from '../../utils/metrics';

type ChartMode = 'progress' | 'stacked';
type SortMode = 'name' | 'progress_desc' | 'progress_asc' | 'pending_desc';

const BAR_COLOR_CLASS: Record<GaugeColor, string> = {
  gray: 'bg-slate-300',
  red: 'bg-red-600',
  amber: 'bg-amber-500',
  green: 'bg-emerald-600',
};

export function StaffComparisonChart({
  items,
  onSelectStaff,
}: {
  items: StaffMetrics[];
  onSelectStaff: (staff: StaffRecord) => void;
}) {
  const [mode, setMode] = useState<ChartMode>('progress');
  const [sortMode, setSortMode] = useState<SortMode>('name');

  const sortedItems = useMemo(() => {
    const copy = items.slice();
    copy.sort((a, b) => {
      if (sortMode === 'progress_desc') {
        const av = a.summary.avgProgress ?? -1;
        const bv = b.summary.avgProgress ?? -1;
        return bv - av || a.staff.full_name.localeCompare(b.staff.full_name, 'th');
      }
      if (sortMode === 'progress_asc') {
        const av = a.summary.avgProgress ?? 101;
        const bv = b.summary.avgProgress ?? 101;
        return av - bv || a.staff.full_name.localeCompare(b.staff.full_name, 'th');
      }
      if (sortMode === 'pending_desc') {
        return (
          b.summary.activeHolding - a.summary.activeHolding ||
          b.summary.blockedOrOverdue - a.summary.blockedOrOverdue ||
          a.staff.full_name.localeCompare(b.staff.full_name, 'th')
        );
      }
      return (
        a.staff.sort_order - b.staff.sort_order ||
        a.staff.full_name.localeCompare(b.staff.full_name, 'th')
      );
    });
    return copy;
  }, [items, sortMode]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[#0F2942]">
            <BarChart3 className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <span>เปรียบเทียบผลการปฏิบัติงานรายบุคคล</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            คลิกที่รายชื่อเพื่อดูหรืออัปเดตงานของบุคลากรคนนั้น
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="รูปแบบการแสดงผลแถบเปรียบเทียบ"
            className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5"
          >
            <button
              type="button"
              aria-pressed={mode === 'progress'}
              onClick={() => setMode('progress')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'progress'
                  ? 'bg-[#0F2942] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              % ความคืบหน้า
            </button>
            <button
              type="button"
              aria-pressed={mode === 'stacked'}
              onClick={() => setMode('stacked')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'stacked'
                  ? 'bg-[#0F2942] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              สัดส่วนสถานะ
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="comparison-sort" className="text-xs font-semibold text-slate-600">
              เรียงตาม:
            </label>
            <select
              id="comparison-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 sm:text-sm"
            >
              <option value="name">รายชื่อ</option>
              <option value="progress_desc">% มากไปน้อย</option>
              <option value="progress_asc">% น้อยไปมาก</option>
              <option value="pending_desc">งานค้างมากสุด</option>
            </select>
          </div>
        </div>
      </div>

      {mode === 'stacked' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-100 bg-white px-5 py-2.5 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
            เสร็จสิ้น
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" aria-hidden="true" />
            กำลังดำเนินการ
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" aria-hidden="true" />
            รอดำเนินการ
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-red-600" aria-hidden="true" />
            ติดปัญหา
          </span>
        </div>
      )}

      {sortedItems.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-500">ยังไม่มีบุคลากรที่ใช้งานอยู่ในระบบ</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {sortedItems.map(({ staff, summary }) => {
            const total = summary.total;
            return (
              <button
                key={staff.id}
                type="button"
                onClick={() => onSelectStaff(staff)}
                className="group flex w-full flex-col gap-2 px-5 py-3.5 text-left transition-colors hover:bg-blue-50/50 sm:flex-row sm:items-center sm:gap-4"
              >
                <div className="min-w-0 sm:w-56 sm:shrink-0">
                  <p className="truncate text-sm font-semibold text-[#0F2942] group-hover:text-blue-800">
                    {staff.full_name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {staff.position}
                    {summary.blockedOrOverdue > 0 && (
                      <span className="ml-1.5 font-semibold text-red-700">
                        · ต้องเร่งติดตาม {summary.blockedOrOverdue}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex-1 min-w-0">
                  {mode === 'progress' ? (
                    <div className="h-5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      {summary.avgProgress !== null && (
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${BAR_COLOR_CLASS[summary.gaugeColor]}`}
                          style={{ width: `${Math.max(summary.avgProgress, 2)}%` }}
                        />
                      )}
                    </div>
                  ) : total === 0 ? (
                    <div className="flex h-5 w-full items-center justify-center rounded-full bg-slate-100 text-[11px] font-medium text-slate-500">
                      ยังไม่มีงาน
                    </div>
                  ) : (
                    <div className="flex h-5 w-full overflow-hidden rounded-full bg-slate-200">
                      {summary.done > 0 && (
                        <div
                          className="h-full bg-emerald-600 transition-all"
                          style={{ width: `${(summary.done / total) * 100}%` }}
                          title={`เสร็จสิ้น ${summary.done} งาน`}
                        />
                      )}
                      {summary.inProgress > 0 && (
                        <div
                          className="h-full bg-blue-600 transition-all"
                          style={{ width: `${(summary.inProgress / total) * 100}%` }}
                          title={`กำลังดำเนินการ ${summary.inProgress} งาน`}
                        />
                      )}
                      {summary.pending > 0 && (
                        <div
                          className="h-full bg-slate-400 transition-all"
                          style={{ width: `${(summary.pending / total) * 100}%` }}
                          title={`รอดำเนินการ ${summary.pending} งาน`}
                        />
                      )}
                      {summary.blocked > 0 && (
                        <div
                          className="h-full bg-red-600 transition-all"
                          style={{ width: `${(summary.blocked / total) * 100}%` }}
                          title={`ติดปัญหา ${summary.blocked} งาน`}
                        />
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 sm:w-32 sm:shrink-0 sm:justify-end">
                  <div className="text-left sm:text-right">
                    {mode === 'progress' ? (
                      <p className="text-sm font-bold text-[#0F2942]">
                        {summary.avgProgress === null ? (
                          <span className="text-xs font-medium text-slate-500">ยังไม่มีงาน</span>
                        ) : (
                          `${summary.avgProgress}%`
                        )}
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-slate-700">
                        เสร็จ {summary.done}/{total}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500">ค้าง {summary.activeHolding} งาน</p>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700"
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
