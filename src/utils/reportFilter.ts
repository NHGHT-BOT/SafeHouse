import type { TaskRecord, TaskStatus } from '../types/database';
import { isTaskOverdue } from './metrics.ts';

export type ReportScope = 'OVERVIEW' | 'INDIVIDUAL';
export type ReportPeriodType = 'MONTHLY' | 'HALF_YEAR' | 'CUSTOM';
export type HalfYearCycle = 'H1' | 'H2';
export type ReportStatusFilter = 'ALL' | TaskStatus | 'BLOCKED_OR_OVERDUE';

export const THAI_MONTH_FULL_NAMES = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export const STATUS_FILTER_LABELS: Record<ReportStatusFilter, string> = {
  ALL: 'ทุกสถานะ',
  PENDING: 'รอดำเนินการ',
  IN_PROGRESS: 'กำลังดำเนินการ',
  BLOCKED: 'ติดปัญหา',
  DONE: 'เสร็จสิ้น',
  BLOCKED_OR_OVERDUE: 'ติดปัญหาหรือเกินกำหนด',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIsoToThaiShort(iso: string): string {
  const [yStr, mStr, dStr] = iso.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d) return iso;
  return `${d} ${THAI_MONTH_SHORT[m - 1]} ${y + 543}`;
}

export function getDateRangeForPeriod(input: {
  periodType: ReportPeriodType;
  yearCE: number;
  month: number; // 1-12
  halfYearCycle: HalfYearCycle;
  fiscalYearBE: number;
  customStart: string;
  customEnd: string;
}): { startDate: string; endDate: string; periodLabel: string } {
  if (input.periodType === 'MONTHLY') {
    const safeMonth = Math.max(1, Math.min(12, Math.round(input.month)));
    const lastDay = new Date(Date.UTC(input.yearCE, safeMonth, 0)).getUTCDate();
    const startDate = `${input.yearCE}-${pad2(safeMonth)}-01`;
    const endDate = `${input.yearCE}-${pad2(safeMonth)}-${pad2(lastDay)}`;
    const periodLabel = `ประจำเดือน${THAI_MONTH_FULL_NAMES[safeMonth - 1]} พ.ศ. ${input.yearCE + 543} (${formatIsoToThaiShort(startDate)} – ${formatIsoToThaiShort(endDate)})`;
    return { startDate, endDate, periodLabel };
  }

  if (input.periodType === 'HALF_YEAR') {
    const fiscalYearCE = input.fiscalYearBE - 543;
    if (input.halfYearCycle === 'H1') {
      const startDate = `${fiscalYearCE - 1}-10-01`;
      const endDate = `${fiscalYearCE}-03-31`;
      const periodLabel = `รอบ 6 เดือน (รอบที่ 1: 1 ต.ค. ${input.fiscalYearBE - 1} – 31 มี.ค. ${input.fiscalYearBE})`;
      return { startDate, endDate, periodLabel };
    }
    const startDate = `${fiscalYearCE}-04-01`;
    const endDate = `${fiscalYearCE}-09-30`;
    const periodLabel = `รอบ 6 เดือน (รอบที่ 2: 1 เม.ย. ${input.fiscalYearBE} – 30 ก.ย. ${input.fiscalYearBE})`;
    return { startDate, endDate, periodLabel };
  }

  const rawStart = input.customStart || input.customEnd;
  const rawEnd = input.customEnd || input.customStart;
  const [startDate, endDate] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
  const periodLabel = `ช่วงวันที่ ${formatIsoToThaiShort(startDate)} – ${formatIsoToThaiShort(endDate)}`;
  return { startDate, endDate, periodLabel };
}

export function filterTasksForReport(
  tasks: TaskRecord[],
  options: {
    scope: ReportScope;
    staffId?: string | null;
    startDate: string;
    endDate: string;
    statusFilter: ReportStatusFilter;
    todayBangkokIso: string;
  },
): TaskRecord[] {
  return tasks
    .filter((task) => {
      if (task.is_deleted) return false;
      if (options.startDate && task.due_date < options.startDate) return false;
      if (options.endDate && task.due_date > options.endDate) return false;
      if (options.scope === 'INDIVIDUAL' && task.assignee_id !== options.staffId) {
        return false;
      }

      if (options.statusFilter === 'BLOCKED_OR_OVERDUE') {
        return task.status === 'BLOCKED' || isTaskOverdue(task, options.todayBangkokIso);
      }
      if (options.statusFilter !== 'ALL' && task.status !== options.statusFilter) {
        return false;
      }
      return true;
    })
    .slice()
    .sort(
      (a, b) =>
        a.due_date.localeCompare(b.due_date) ||
        a.title.localeCompare(b.title, 'th'),
    );
}
