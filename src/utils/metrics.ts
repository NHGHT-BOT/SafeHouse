import type { GaugeColor, StaffRecord, TaskRecord, TaskStatus } from '../types/database';

export interface TaskSummary {
  total: number;
  pending: number;
  inProgress: number;
  blocked: number;
  done: number;
  overdue: number;
  blockedOrOverdue: number;
  activeHolding: number;
  avgProgress: number | null;
  gaugeColor: GaugeColor;
}

export interface StaffMetrics {
  staff: StaffRecord;
  summary: TaskSummary;
}

export interface DashboardMetrics {
  todayBangkokIso: string;
  overview: TaskSummary;
  perStaff: StaffMetrics[];
}

export function isTaskOverdue(
  task: Pick<TaskRecord, 'due_date' | 'status' | 'is_deleted'>,
  todayBangkokIso: string,
): boolean {
  if (task.is_deleted || task.status === 'DONE') return false;
  return task.due_date < todayBangkokIso;
}

export function getGaugeColor(
  avgProgress: number | null,
  hasBlockedOrOverdue: boolean,
): GaugeColor {
  if (avgProgress === null) return 'gray';
  if (hasBlockedOrOverdue || avgProgress < 40) return 'red';
  if (avgProgress < 80) return 'amber';
  return 'green';
}

export function computeTaskSummary(
  tasks: TaskRecord[],
  todayBangkokIso: string,
): TaskSummary {
  const activeTasks = tasks.filter((t) => !t.is_deleted);
  const total = activeTasks.length;

  if (total === 0) {
    return {
      total: 0,
      pending: 0,
      inProgress: 0,
      blocked: 0,
      done: 0,
      overdue: 0,
      blockedOrOverdue: 0,
      activeHolding: 0,
      avgProgress: null,
      gaugeColor: 'gray',
    };
  }

  let pending = 0;
  let inProgress = 0;
  let blocked = 0;
  let done = 0;
  let overdue = 0;
  let blockedOrOverdue = 0;
  let progressSum = 0;

  for (const task of activeTasks) {
    progressSum += task.progress;
    if (task.status === 'PENDING') pending++;
    else if (task.status === 'IN_PROGRESS') inProgress++;
    else if (task.status === 'BLOCKED') blocked++;
    else if (task.status === 'DONE') done++;

    const taskOverdue = isTaskOverdue(task, todayBangkokIso);
    if (taskOverdue) overdue++;
    if (task.status === 'BLOCKED' || taskOverdue) {
      blockedOrOverdue++;
    }
  }

  const avgProgress = Math.round(progressSum / total);
  const gaugeColor = getGaugeColor(avgProgress, blockedOrOverdue > 0);

  return {
    total,
    pending,
    inProgress,
    blocked,
    done,
    overdue,
    blockedOrOverdue,
    activeHolding: total - done,
    avgProgress,
    gaugeColor,
  };
}

function defaultBangkokTodayIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function computeDashboardMetrics(
  staffList: StaffRecord[],
  tasks: TaskRecord[],
  options?: { includeInactive?: boolean; todayBangkokIso?: string },
): DashboardMetrics {
  const includeInactive = options?.includeInactive ?? false;
  const todayBangkokIso = options?.todayBangkokIso ?? defaultBangkokTodayIso();

  const eligibleStaff = staffList
    .filter((s) => s.role !== 'SUPER_ADMIN' && (includeInactive || s.is_active))
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order || a.full_name.localeCompare(b.full_name, 'th'));

  const eligibleStaffIds = new Set(eligibleStaff.map((s) => s.id));
  const tasksByStaff = new Map<string, TaskRecord[]>();
  const eligibleTasks: TaskRecord[] = [];

  for (const task of tasks) {
    if (task.is_deleted) continue;
    if (!eligibleStaffIds.has(task.assignee_id)) continue;
    eligibleTasks.push(task);
    const bucket = tasksByStaff.get(task.assignee_id);
    if (bucket) bucket.push(task);
    else tasksByStaff.set(task.assignee_id, [task]);
  }

  return {
    todayBangkokIso,
    overview: computeTaskSummary(eligibleTasks, todayBangkokIso),
    perStaff: eligibleStaff.map((staff) => ({
      staff,
      summary: computeTaskSummary(tasksByStaff.get(staff.id) ?? [], todayBangkokIso),
    })),
  };
}

/**
 * Keeps task status and progress consistent with DB constraint:
 * status = DONE <-> progress = 100
 */
export function normalizeStatusAndProgress(
  next: { status?: TaskStatus; progress?: number },
  prev: { status: TaskStatus; progress: number },
): { status: TaskStatus; progress: number } {
  let status = next.status ?? prev.status;
  let progress = next.progress !== undefined ? Math.max(0, Math.min(100, Math.round(next.progress))) : prev.progress;

  if (next.status !== undefined && next.progress === undefined) {
    if (next.status === 'DONE') {
      progress = 100;
    } else if (progress === 100) {
      progress = next.status === 'PENDING' ? 0 : 50;
    }
  } else if (next.progress !== undefined && next.status === undefined) {
    if (progress === 100) {
      status = 'DONE';
    } else if (status === 'DONE') {
      status = progress === 0 ? 'PENDING' : 'IN_PROGRESS';
    }
  } else {
    if (status === 'DONE') progress = 100;
    else if (progress === 100) status = 'DONE';
  }

  return { status, progress };
}
