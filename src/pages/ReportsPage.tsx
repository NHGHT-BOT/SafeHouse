import { useMemo, useState } from 'react';
import { Download, FileText, Printer, RefreshCw } from 'lucide-react';
import { PrintableReport } from '../components/reports/PrintableReport';
import { useAuth } from '../contexts/AuthContext';
import { useTasksRealtime } from '../hooks/useTasksRealtime';
import {
  TASK_STATUS_LABELS,
  type StaffRecord,
  type StaffRole,
  type TaskRecord,
} from '../types/database';
import { buildReportCsv, downloadCsvFile } from '../utils/csvExport';
import { computeDashboardMetrics, isTaskOverdue } from '../utils/metrics';
import {
  filterTasksForReport,
  getDateRangeForPeriod,
  STATUS_FILTER_LABELS,
  THAI_MONTH_FULL_NAMES,
  type HalfYearCycle,
  type ReportPeriodType,
  type ReportScope,
  type ReportStatusFilter,
} from '../utils/reportFilter';
import { formatThaiDate, getBangkokTodayIso } from '../utils/thaiDate';

export interface ReportsDemoData {
  role: StaffRole;
  staffId: string;
  staffList: StaffRecord[];
  tasks: TaskRecord[];
}

export function ReportsPage({ demoData }: { demoData?: ReportsDemoData }) {
  const { staff: authStaff } = useAuth();
  const isDemo = Boolean(demoData);

  const realtime = useTasksRealtime({
    enabled: !isDemo,
    channelKey: `reports-${authStaff?.id ?? 'anon'}`,
  });

  const activeRole = isDemo ? demoData!.role : (authStaff?.role ?? 'STAFF');
  const activeStaffId = isDemo ? demoData!.staffId : (authStaff?.id ?? null);
  const canViewAll =
    activeRole === 'EXECUTIVE' ||
    activeRole === 'OFFICE_HEAD' ||
    activeRole === 'SUPER_ADMIN';

  const staffList = isDemo ? (demoData?.staffList ?? []) : realtime.staffList;
  const tasks = isDemo ? (demoData?.tasks ?? []) : realtime.tasks;

  const todayBangkokIso = getBangkokTodayIso();
  const [defaultYearStr, defaultMonthStr] = todayBangkokIso.split('-');
  const defaultYearCE = Number(defaultYearStr) || 2026;
  const defaultMonth = Number(defaultMonthStr) || 12;
  const defaultFiscalYearBE = defaultMonth >= 10 ? defaultYearCE + 544 : defaultYearCE + 543;
  const defaultHalfYear: HalfYearCycle = defaultMonth >= 4 && defaultMonth <= 9 ? 'H2' : 'H1';

  const [scope, setScope] = useState<ReportScope>(canViewAll ? 'OVERVIEW' : 'INDIVIDUAL');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    activeRole === 'SUPER_ADMIN' ? '' : (activeStaffId ?? ''),
  );
  const [periodType, setPeriodType] = useState<ReportPeriodType>('MONTHLY');
  const [yearCE, setYearCE] = useState<number>(defaultYearCE);
  const [month, setMonth] = useState<number>(defaultMonth);
  const [halfYearCycle, setHalfYearCycle] = useState<HalfYearCycle>(defaultHalfYear);
  const [fiscalYearBE, setFiscalYearBE] = useState<number>(defaultFiscalYearBE);
  const [customStart, setCustomStart] = useState<string>(`${defaultYearCE}-${String(defaultMonth).padStart(2, '0')}-01`);
  const [customEnd, setCustomEnd] = useState<string>(todayBangkokIso);
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>('ALL');

  const effectiveScope: ReportScope = canViewAll ? scope : 'INDIVIDUAL';
  const sortedAllStaff = useMemo(
    () =>
      staffList
        .filter((s) => s.role !== 'SUPER_ADMIN')
        .slice()
        .sort(
          (a, b) =>
            Number(b.is_active) - Number(a.is_active) ||
            a.sort_order - b.sort_order ||
            a.full_name.localeCompare(b.full_name, 'th'),
        ),
    [staffList],
  );

  const effectiveStaffId = canViewAll
    ? sortedAllStaff.some((s) => s.id === selectedStaffId)
      ? selectedStaffId
      : sortedAllStaff[0]?.id || null
    : activeStaffId;

  const staffById = useMemo(
    () => new Map(staffList.map((s) => [s.id, s])),
    [staffList],
  );

  const selectedStaff = effectiveStaffId ? (staffById.get(effectiveStaffId) ?? null) : null;

  const dateRange = useMemo(
    () =>
      getDateRangeForPeriod({
        periodType,
        yearCE,
        month,
        halfYearCycle,
        fiscalYearBE,
        customStart,
        customEnd,
      }),
    [periodType, yearCE, month, halfYearCycle, fiscalYearBE, customStart, customEnd],
  );

  const filteredTasks = useMemo(
    () =>
      filterTasksForReport(tasks, {
        scope: effectiveScope,
        staffId: effectiveStaffId,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        statusFilter,
        todayBangkokIso,
      }),
    [tasks, effectiveScope, effectiveStaffId, dateRange, statusFilter, todayBangkokIso],
  );

  // Historical reports include inactive staff (is_active = false)
  const reportMetrics = useMemo(
    () =>
      computeDashboardMetrics(staffList, filteredTasks, {
        includeInactive: true,
        todayBangkokIso,
      }),
    [staffList, filteredTasks, todayBangkokIso],
  );

  const generatedDateThai = formatThaiDate(todayBangkokIso);
  const yearOptionsCE = [defaultYearCE - 2, defaultYearCE - 1, defaultYearCE, defaultYearCE + 1];
  const fiscalYearOptionsBE = [
    defaultFiscalYearBE - 2,
    defaultFiscalYearBE - 1,
    defaultFiscalYearBE,
    defaultFiscalYearBE + 1,
  ];

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    const csvRows = filteredTasks.map((task, idx) => {
      const assignee = staffById.get(task.assignee_id);
      const overdue = isTaskOverdue(task, todayBangkokIso);
      return {
        index: idx + 1,
        title: task.title,
        description: task.description ?? '',
        assigneeName: assignee?.full_name ?? '',
        position: assignee?.position ?? '',
        unit: assignee?.unit ?? '',
        accountStatus: assignee ? (assignee.is_active ? 'ใช้งานอยู่' : 'ปิดใช้งาน') : '',
        dueDateThai: formatThaiDate(task.due_date),
        statusThai: TASK_STATUS_LABELS[task.status],
        overdueLabel: overdue ? 'เกินกำหนด' : 'ปกติ',
        progress: task.progress,
        note: task.note ?? '',
      };
    });

    const csvContent = buildReportCsv(csvRows);
    const scopeSlug = effectiveScope === 'OVERVIEW' ? 'overview' : 'individual';
    const filename = `safehouse-report-${scopeSlug}-${dateRange.startDate}-to-${dateRange.endDate}.csv`;
    downloadCsvFile(csvContent, filename);
  };

  return (
    <div className="space-y-6">
      {/* Control Panel (hidden during printing) */}
      <section className="no-print space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold text-[#0F2942]">
              <FileText className="h-6 w-6 text-blue-700" aria-hidden="true" />
              <span>รายงานผลการปฏิบัติงาน</span>
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {canViewAll
                ? 'เลือกขอบเขตภาพรวมหรือรายบุคคล (รวมบุคลากรที่ปิดใช้งานย้อนหลัง) เพื่อพิมพ์ A4 หรือส่งออก CSV'
                : 'ออกรายงานและส่งออก CSV เฉพาะงานที่ได้รับมอบหมายของตนเอง'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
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
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>ส่งออก CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F2942] px-4 text-sm font-semibold text-white hover:bg-[#173A5C]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>พิมพ์ / บันทึก PDF (A4)</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-2 xl:grid-cols-4">
          {/* Scope */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600">ขอบเขตรายงาน</span>
            {canViewAll ? (
              <div className="flex gap-1.5 rounded-xl border border-slate-300 bg-slate-50 p-1">
                <button
                  type="button"
                  aria-pressed={effectiveScope === 'OVERVIEW'}
                  onClick={() => setScope('OVERVIEW')}
                  className={`min-h-[36px] flex-1 rounded-lg px-2 text-xs font-semibold transition-colors ${
                    effectiveScope === 'OVERVIEW'
                      ? 'bg-[#0F2942] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  ภาพรวม
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveScope === 'INDIVIDUAL'}
                  onClick={() => setScope('INDIVIDUAL')}
                  className={`min-h-[36px] flex-1 rounded-lg px-2 text-xs font-semibold transition-colors ${
                    effectiveScope === 'INDIVIDUAL'
                      ? 'bg-[#0F2942] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  รายบุคคล
                </button>
              </div>
            ) : (
              <div className="flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-slate-100 px-3 text-sm font-medium text-slate-700">
                เฉพาะงานของตนเอง
              </div>
            )}
          </div>

          {/* Individual Staff Selector */}
          {canViewAll && effectiveScope === 'INDIVIDUAL' && (
            <div className="space-y-1.5">
              <label htmlFor="report-staff" className="block text-xs font-semibold text-slate-600">
                เลือกบุคลากร (รวมปิดใช้งาน)
              </label>
              <select
                id="report-staff"
                value={effectiveStaffId ?? ''}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                {sortedAllStaff.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.full_name}
                    {!person.is_active ? ' (ปิดใช้งาน)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Period Type */}
          <div className="space-y-1.5">
            <label htmlFor="report-period-type" className="block text-xs font-semibold text-slate-600">
              รูปแบบช่วงวันที่ (อิงกำหนดส่ง)
            </label>
            <select
              id="report-period-type"
              value={periodType}
              onChange={(e) => setPeriodType(e.target.value as ReportPeriodType)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="MONTHLY">รายเดือน</option>
              <option value="HALF_YEAR">รอบ 6 เดือน (ปีงบประมาณ)</option>
              <option value="CUSTOM">กำหนดช่วงวันที่เอง</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="space-y-1.5">
            <label htmlFor="report-status" className="block text-xs font-semibold text-slate-600">
              สถานะงาน
            </label>
            <select
              id="report-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ReportStatusFilter)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {(Object.keys(STATUS_FILTER_LABELS) as ReportStatusFilter[]).map((key) => (
                <option key={key} value={key}>
                  {STATUS_FILTER_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dynamic Date Range Controls */}
        <div className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-3.5">
          {periodType === 'MONTHLY' && (
            <>
              <div className="space-y-1">
                <label htmlFor="report-month" className="block text-xs font-semibold text-slate-600">
                  เดือน
                </label>
                <select
                  id="report-month"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {THAI_MONTH_FULL_NAMES.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="report-year" className="block text-xs font-semibold text-slate-600">
                  ปี พ.ศ.
                </label>
                <select
                  id="report-year"
                  value={yearCE}
                  onChange={(e) => setYearCE(Number(e.target.value))}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {yearOptionsCE.map((y) => (
                    <option key={y} value={y}>
                      {y + 543}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {periodType === 'HALF_YEAR' && (
            <>
              <div className="space-y-1">
                <label htmlFor="report-cycle" className="block text-xs font-semibold text-slate-600">
                  รอบประเมิน 6 เดือน
                </label>
                <select
                  id="report-cycle"
                  value={halfYearCycle}
                  onChange={(e) => setHalfYearCycle(e.target.value as HalfYearCycle)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="H1">รอบที่ 1 (1 ต.ค. – 31 มี.ค.)</option>
                  <option value="H2">รอบที่ 2 (1 เม.ย. – 30 ก.ย.)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="report-fiscal-year" className="block text-xs font-semibold text-slate-600">
                  ปีงบประมาณ พ.ศ.
                </label>
                <select
                  id="report-fiscal-year"
                  value={fiscalYearBE}
                  onChange={(e) => setFiscalYearBE(Number(e.target.value))}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {fiscalYearOptionsBE.map((fy) => (
                    <option key={fy} value={fy}>
                      {fy}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {periodType === 'CUSTOM' && (
            <>
              <div className="space-y-1">
                <label htmlFor="report-start" className="block text-xs font-semibold text-slate-600">
                  ตั้งแต่วันที่
                </label>
                <input
                  id="report-start"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="report-end" className="block text-xs font-semibold text-slate-600">
                  ถึงวันที่
                </label>
                <input
                  id="report-end"
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
            </>
          )}

          <p className="ml-auto text-xs text-slate-600">
            พบข้อมูลทั้งหมด <strong className="text-[#0F2942]">{filteredTasks.length}</strong> รายการ
          </p>
        </div>

        {!isDemo && realtime.error && (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            {realtime.error}
          </div>
        )}
      </section>

      {/* A4 Printable Preview Sheet */}
      {!isDemo && realtime.loading ? (
        <div className="no-print rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          กำลังเตรียมข้อมูลรายงาน...
        </div>
      ) : (
        <PrintableReport
          scope={effectiveScope}
          selectedStaff={selectedStaff}
          periodLabel={dateRange.periodLabel}
          statusFilterLabel={STATUS_FILTER_LABELS[statusFilter]}
          generatedDateThai={generatedDateThai}
          todayBangkokIso={todayBangkokIso}
          tasks={filteredTasks}
          staffById={staffById}
          perStaffSummary={reportMetrics.perStaff}
        />
      )}
    </div>
  );
}
