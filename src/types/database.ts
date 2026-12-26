export type StaffRole = 'EXECUTIVE' | 'OFFICE_HEAD' | 'STAFF';

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';

export type GaugeColor = 'gray' | 'red' | 'amber' | 'green';

export interface StaffRecord {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  position: string;
  position_level: string | null;
  unit: string;
  email: string;
  role: StaffRole;
  is_active: boolean;
  must_change_password: boolean;
  sort_order: number;
  created_at: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string | null;
  assignee_id: string;
  assigner_id: string | null;
  due_date: string;
  progress: number;
  status: TaskStatus;
  note: string | null;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffWithTaskCount extends StaffRecord {
  linked_task_count: number;
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  EXECUTIVE: 'ผู้บริหาร',
  OFFICE_HEAD: 'หัวหน้าสำนักงานคณบดี',
  STAFF: 'บุคลากร',
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  EXECUTIVE: 'ดูภาพรวมและรายงานผลการปฏิบัติงานของทุกบุคลากร (อ่านอย่างเดียว)',
  OFFICE_HEAD: 'ดูภาพรวม มอบหมายงาน จัดการบุคลากร และตรวจสอบประวัติการแก้ไข',
  STAFF: 'ดูและอัปเดตความคืบหน้าเฉพาะงานที่ได้รับมอบหมายของตนเอง',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: 'รอดำเนินการ',
  IN_PROGRESS: 'กำลังดำเนินการ',
  BLOCKED: 'ติดปัญหา',
  DONE: 'เสร็จสิ้น',
};
