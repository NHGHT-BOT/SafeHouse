import type { StaffRecord, TaskRecord, TaskStatus } from '../types/database';
import { getBangkokTodayIso } from '../utils/thaiDate';
import { DEMO_PREVIEW_STAFF } from './demoPreviewData';

/**
 * Dev-only stress-test dataset for Phase 4 Print A4 & CSV verification.
 * Contains 1 inactive staff member and 32 tasks with long Thai text (> 2 A4 pages)
 * plus a formula-prefixed note to verify CSV injection protection.
 */
const TODAY = getBangkokTodayIso();
const [YEAR_STR, MONTH_STR] = TODAY.split('-');
const YEAR = Number(YEAR_STR) || 2026;
const MONTH = Number(MONTH_STR) || 12;
const MONTH_PAD = String(MONTH).padStart(2, '0');
const LAST_DAY = new Date(Date.UTC(YEAR, MONTH, 0)).getUTCDate();

export const DEMO_REPORT_STAFF: StaffRecord[] = [
  ...DEMO_PREVIEW_STAFF,
  {
    id: 'demo-inactive-1',
    auth_user_id: null,
    full_name: 'ตัวอย่าง บุคลากรที่ย้ายหน่วยงาน',
    position: 'นักจัดการงานทั่วไป',
    position_level: 'ชำนาญการ',
    unit: 'งานบริหารงานบุคคล',
    email: 'inactive.demo@example.edu',
    role: 'STAFF',
    is_active: false,
    must_change_password: false,
    sort_order: 7,
    created_at: '2025-01-01T00:00:00Z',
  },
];

const STATUS_CYCLE: TaskStatus[] = ['DONE', 'IN_PROGRESS', 'BLOCKED', 'PENDING'];
const PROGRESS_CYCLE = [100, 65, 35, 0];

export const DEMO_REPORT_TASKS: TaskRecord[] = Array.from({ length: 32 }, (_, idx) => {
  const num = idx + 1;
  const status = STATUS_CYCLE[idx % STATUS_CYCLE.length];
  const progress = PROGRESS_CYCLE[idx % PROGRESS_CYCLE.length];
  const assignee = DEMO_REPORT_STAFF[idx % DEMO_REPORT_STAFF.length];
  const day = String(((idx * 3) % LAST_DAY) + 1).padStart(2, '0');

  return {
    id: `demo-report-task-${num}`,
    title: `รายการที่ ${num}: จัดทำและตรวจสอบเอกสารสรุปผลการดำเนินงานตามแผนปฏิบัติราชการประจำปีและรายงานตัวชี้วัดคุณภาพการศึกษาคณะครุศาสตร์`,
    description: `รวบรวมข้อมูลเชิงประจักษ์จากหลักสูตรและหน่วยงานภายในสำนักงานคณบดี พร้อมตรวจสอบความถูกต้องครบถ้วนของหลักฐานประกอบการประเมินคุณภาพภายใน (รอบรายงานลำดับที่ ${num})`,
    assignee_id: assignee.id,
    assigner_id: 'demo-head',
    due_date: `${YEAR}-${MONTH_PAD}-${day}`,
    progress,
    status,
    note:
      num === 1
        ? '=สรุปตัวเลข + หมายเหตุทดสอบป้องกันสูตร Excel พร้อมข้อความภาษาไทยขนาดยาวเพื่อยืนยันว่าตาราง A4 ตัดบรรทัดได้เรียบร้อยโดยไม่ล้นขอบกระดาษ'
        : `บันทึกผลการติดตามครั้งที่ ${num}: ประสานงานผู้เกี่ยวข้องเพื่อตรวจสอบรายละเอียดเอกสารแนบ รายการคำสั่งแต่งตั้งคณะกรรมการ และเตรียมนำเสนอต่อที่ประชุมผู้บริหารประจำเดือน`,
    is_deleted: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  };
});
