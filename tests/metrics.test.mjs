import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardMetrics,
  computeTaskSummary,
  getGaugeColor,
  isTaskOverdue,
  normalizeStatusAndProgress,
} from '../src/utils/metrics.ts';

const TODAY = '2026-12-26';

function makeStaff(id, isActive = true, sortOrder = 1) {
  return {
    id,
    auth_user_id: null,
    full_name: `Staff ${id}`,
    position: 'Officer',
    position_level: null,
    unit: 'Unit',
    email: `${id}@example.edu`,
    role: 'STAFF',
    is_active: isActive,
    must_change_password: false,
    sort_order: sortOrder,
    created_at: '2026-01-01T00:00:00Z',
  };
}

function makeTask(id, assigneeId, overrides = {}) {
  return {
    id,
    title: `Task ${id}`,
    description: null,
    assignee_id: assigneeId,
    assigner_id: null,
    due_date: '2026-12-30',
    progress: 50,
    status: 'IN_PROGRESS',
    note: null,
    is_deleted: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('isTaskOverdue respects Bangkok date boundary and DONE/deleted state', () => {
  assert.equal(isTaskOverdue(makeTask('1', 's1', { due_date: '2026-12-25', status: 'IN_PROGRESS' }), TODAY), true);
  assert.equal(isTaskOverdue(makeTask('2', 's1', { due_date: '2026-12-26', status: 'IN_PROGRESS' }), TODAY), false);
  assert.equal(isTaskOverdue(makeTask('3', 's1', { due_date: '2026-12-20', status: 'DONE', progress: 100 }), TODAY), false);
  assert.equal(isTaskOverdue(makeTask('4', 's1', { due_date: '2026-12-20', is_deleted: true }), TODAY), false);
});

test('getGaugeColor applies exact thresholds and blocked/overdue override', () => {
  assert.equal(getGaugeColor(null, false), 'gray');
  assert.equal(getGaugeColor(0, false), 'red');
  assert.equal(getGaugeColor(39, false), 'red');
  assert.equal(getGaugeColor(40, false), 'amber');
  assert.equal(getGaugeColor(79, false), 'amber');
  assert.equal(getGaugeColor(80, false), 'green');
  assert.equal(getGaugeColor(100, false), 'green');
  assert.equal(getGaugeColor(95, true), 'red');
});

test('computeTaskSummary counts blocked-and-overdue uniquely and excludes deleted tasks', () => {
  const tasks = [
    makeTask('1', 's1', { status: 'BLOCKED', progress: 30, due_date: '2026-12-20' }), // BOTH blocked & overdue -> counts as 1
    makeTask('2', 's1', { status: 'IN_PROGRESS', progress: 70, due_date: '2026-12-22' }), // overdue only -> counts as 1
    makeTask('3', 's1', { status: 'DONE', progress: 100, due_date: '2026-12-10' }), // done
    makeTask('4', 's1', { status: 'PENDING', progress: 0, due_date: '2026-12-30', is_deleted: true }), // deleted
  ];
  const summary = computeTaskSummary(tasks, TODAY);
  assert.equal(summary.total, 3);
  assert.equal(summary.blocked, 1);
  assert.equal(summary.overdue, 2);
  assert.equal(summary.blockedOrOverdue, 2);
  assert.equal(summary.done, 1);
  assert.equal(summary.activeHolding, 2);
  assert.equal(summary.avgProgress, Math.round((30 + 70 + 100) / 3));
  assert.equal(summary.gaugeColor, 'red');

  const empty = computeTaskSummary([], TODAY);
  assert.equal(empty.avgProgress, null);
  assert.equal(empty.gaugeColor, 'gray');
});

test('computeDashboardMetrics excludes inactive staff by default and includes when requested', () => {
  const staff = [makeStaff('active', true, 1), makeStaff('inactive', false, 2), makeStaff('empty', true, 3)];
  const tasks = [
    makeTask('t1', 'active', { progress: 80, status: 'IN_PROGRESS' }),
    makeTask('t2', 'inactive', { progress: 20, status: 'IN_PROGRESS' }),
  ];

  const current = computeDashboardMetrics(staff, tasks, { todayBangkokIso: TODAY });
  assert.equal(current.perStaff.length, 2);
  assert.equal(current.overview.total, 1);
  assert.equal(current.overview.avgProgress, 80);
  assert.equal(current.overview.gaugeColor, 'green');
  assert.equal(current.perStaff.find((x) => x.staff.id === 'empty')?.summary.gaugeColor, 'gray');

  const historical = computeDashboardMetrics(staff, tasks, {
    includeInactive: true,
    todayBangkokIso: TODAY,
  });
  assert.equal(historical.perStaff.length, 3);
  assert.equal(historical.overview.total, 2);
  assert.equal(historical.overview.avgProgress, 50);
  assert.equal(historical.overview.gaugeColor, 'amber');
});

test('computeDashboardMetrics excludes SUPER_ADMIN from KPIs, gauges, and perStaff', () => {
  const superAdmin = { ...makeStaff('super', true, 0), role: 'SUPER_ADMIN' };
  const staff = [superAdmin, makeStaff('s1', true, 1), makeStaff('s2', false, 2)];
  const tasks = [
    makeTask('t1', 's1', { progress: 80, status: 'IN_PROGRESS' }),
    makeTask('t2', 'super', { progress: 0, status: 'BLOCKED' }),
  ];

  const current = computeDashboardMetrics(staff, tasks, { todayBangkokIso: TODAY });
  assert.equal(current.perStaff.length, 1);
  assert.equal(current.perStaff[0].staff.id, 's1');
  assert.equal(current.overview.total, 1);
  assert.equal(current.overview.blocked, 0);
  assert.equal(current.overview.avgProgress, 80);
  assert.equal(current.overview.gaugeColor, 'green');

  const historical = computeDashboardMetrics(staff, tasks, {
    includeInactive: true,
    todayBangkokIso: TODAY,
  });
  assert.equal(historical.perStaff.length, 2);
  assert.equal(historical.perStaff.some((x) => x.staff.role === 'SUPER_ADMIN'), false);
  assert.equal(historical.overview.total, 1);
});

test('normalizeStatusAndProgress enforces DONE <-> progress = 100', () => {
  assert.deepEqual(
    normalizeStatusAndProgress({ status: 'DONE' }, { status: 'IN_PROGRESS', progress: 40 }),
    { status: 'DONE', progress: 100 },
  );
  assert.deepEqual(
    normalizeStatusAndProgress({ progress: 100 }, { status: 'IN_PROGRESS', progress: 50 }),
    { status: 'DONE', progress: 100 },
  );
  assert.deepEqual(
    normalizeStatusAndProgress({ status: 'PENDING' }, { status: 'DONE', progress: 100 }),
    { status: 'PENDING', progress: 0 },
  );
  assert.deepEqual(
    normalizeStatusAndProgress({ status: 'IN_PROGRESS' }, { status: 'DONE', progress: 100 }),
    { status: 'IN_PROGRESS', progress: 50 },
  );
  assert.deepEqual(
    normalizeStatusAndProgress({ progress: 60 }, { status: 'DONE', progress: 100 }),
    { status: 'IN_PROGRESS', progress: 60 },
  );
  assert.deepEqual(
    normalizeStatusAndProgress({ progress: 0 }, { status: 'DONE', progress: 100 }),
    { status: 'PENDING', progress: 0 },
  );
});
