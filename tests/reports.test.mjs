import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReportCsv, sanitizeCsvCell } from '../src/utils/csvExport.ts';
import { filterTasksForReport, getDateRangeForPeriod } from '../src/utils/reportFilter.ts';

const TODAY = '2026-12-26';

function makeTask(id, assigneeId, overrides = {}) {
  return {
    id,
    title: `งานที่ ${id}`,
    description: null,
    assignee_id: assigneeId,
    assigner_id: null,
    due_date: '2026-12-15',
    progress: 50,
    status: 'IN_PROGRESS',
    note: null,
    is_deleted: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

test('getDateRangeForPeriod handles MONTHLY, HALF_YEAR (H1/H2), and CUSTOM', () => {
  const feb2026 = getDateRangeForPeriod({
    periodType: 'MONTHLY',
    yearCE: 2026,
    month: 2,
    halfYearCycle: 'H1',
    fiscalYearBE: 2570,
    customStart: '',
    customEnd: '',
  });
  assert.equal(feb2026.startDate, '2026-02-01');
  assert.equal(feb2026.endDate, '2026-02-28');
  assert.match(feb2026.periodLabel, /กุมภาพันธ์ พ\.ศ\. 2569/);

  const febLeap = getDateRangeForPeriod({
    periodType: 'MONTHLY',
    yearCE: 2024,
    month: 2,
    halfYearCycle: 'H1',
    fiscalYearBE: 2567,
    customStart: '',
    customEnd: '',
  });
  assert.equal(febLeap.endDate, '2024-02-29');

  const h1 = getDateRangeForPeriod({
    periodType: 'HALF_YEAR',
    yearCE: 2026,
    month: 12,
    halfYearCycle: 'H1',
    fiscalYearBE: 2570,
    customStart: '',
    customEnd: '',
  });
  assert.equal(h1.startDate, '2026-10-01');
  assert.equal(h1.endDate, '2027-03-31');

  const h2 = getDateRangeForPeriod({
    periodType: 'HALF_YEAR',
    yearCE: 2026,
    month: 5,
    halfYearCycle: 'H2',
    fiscalYearBE: 2569,
    customStart: '',
    customEnd: '',
  });
  assert.equal(h2.startDate, '2026-04-01');
  assert.equal(h2.endDate, '2026-09-30');

  const reversedCustom = getDateRangeForPeriod({
    periodType: 'CUSTOM',
    yearCE: 2026,
    month: 12,
    halfYearCycle: 'H1',
    fiscalYearBE: 2570,
    customStart: '2026-12-31',
    customEnd: '2026-12-01',
  });
  assert.equal(reversedCustom.startDate, '2026-12-01');
  assert.equal(reversedCustom.endDate, '2026-12-31');
});

test('filterTasksForReport filters by due_date, scope (including inactive staff), and status', () => {
  const tasks = [
    makeTask('1', 'active-1', { due_date: '2026-12-01', status: 'DONE', progress: 100 }),
    makeTask('2', 'inactive-1', { due_date: '2026-12-10', status: 'BLOCKED', progress: 30 }),
    makeTask('3', 'active-1', { due_date: '2026-12-20', status: 'IN_PROGRESS', progress: 60 }), // overdue as of 2026-12-26
    makeTask('4', 'active-1', { due_date: '2026-12-28', status: 'PENDING', progress: 0 }),
    makeTask('5', 'active-1', { due_date: '2027-01-02', status: 'PENDING', progress: 0 }), // outside Dec
    makeTask('6', 'active-1', { due_date: '2026-12-15', is_deleted: true }),
  ];

  // Overview includes inactive staff task
  const decAll = filterTasksForReport(tasks, {
    scope: 'OVERVIEW',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    statusFilter: 'ALL',
    todayBangkokIso: TODAY,
  });
  assert.deepEqual(
    decAll.map((t) => t.id),
    ['1', '2', '3', '4'],
  );

  // Individual scope for inactive staff works for historical reports
  const inactiveOnly = filterTasksForReport(tasks, {
    scope: 'INDIVIDUAL',
    staffId: 'inactive-1',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    statusFilter: 'ALL',
    todayBangkokIso: TODAY,
  });
  assert.deepEqual(
    inactiveOnly.map((t) => t.id),
    ['2'],
  );

  // Blocked or overdue filter
  const issues = filterTasksForReport(tasks, {
    scope: 'OVERVIEW',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    statusFilter: 'BLOCKED_OR_OVERDUE',
    todayBangkokIso: TODAY,
  });
  assert.deepEqual(
    issues.map((t) => t.id),
    ['2', '3'],
  );
});

test('sanitizeCsvCell prevents formula injection and escapes quotes/commas/newlines', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A5)'), `"'=SUM(A1:A5)"`);
  assert.equal(sanitizeCsvCell('+cmd|calc'), `"'+cmd|calc"`);
  assert.equal(sanitizeCsvCell('-2+3'), `"'-2+3"`);
  assert.equal(sanitizeCsvCell('@HYPERLINK("http://x")'), `"'@HYPERLINK(""http://x"")"`);
  assert.equal(sanitizeCsvCell('  =1+1'), `"'  =1+1"`);
  assert.equal(sanitizeCsvCell('ข้อความปกติ, มีจุลภาค'), '"ข้อความปกติ, มีจุลภาค"');
  assert.equal(sanitizeCsvCell('บรรทัดที่ 1\nบรรทัดที่ 2'), '"บรรทัดที่ 1\nบรรทัดที่ 2"');
  assert.equal(sanitizeCsvCell('ข้อความภาษาไทยธรรมดา'), 'ข้อความภาษาไทยธรรมดา');
  assert.equal(sanitizeCsvCell(null), '');
});

test('buildReportCsv prepends UTF-8 BOM and protects Thai/formula data', () => {
  const longThai =
    'จัดทำรายงานสรุปผลการดำเนินงานและวิเคราะห์ตัวชี้วัดตามแผนยุทธศาสตร์คณะครุศาสตร์ประจำปีงบประมาณ พ.ศ. 2569 พร้อมภาคผนวกครบถ้วน';
  const csv = buildReportCsv([
    {
      index: 1,
      title: longThai,
      description: 'รายละเอียด "ฉบับปรับปรุง", ครั้งที่ 2',
      assigneeName: 'ตัวอย่าง เจ้าหน้าที่ ก',
      position: 'นักวิชาการศึกษา',
      unit: 'งานบริการการศึกษา',
      accountStatus: 'ใช้งานอยู่',
      dueDateThai: '15 ธ.ค. 2569',
      statusThai: 'ติดปัญหา',
      overdueLabel: 'เกินกำหนด',
      progress: 40,
      note: '=สรุปยอดค้างส่ง + รอเอกสาร',
    },
  ]);

  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  assert.ok(csv.includes(longThai), 'Long Thai title must be preserved without truncation');
  assert.ok(csv.includes(`"'=สรุปยอดค้างส่ง + รอเอกสาร"`), 'Formula injection must be neutralized');
  assert.ok(csv.includes('"รายละเอียด ""ฉบับปรับปรุง"", ครั้งที่ 2"'), 'Quotes and commas must be escaped');
});
