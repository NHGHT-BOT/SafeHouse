export type StaffRole = 'SUPER_ADMIN' | 'EXECUTIVE' | 'OFFICE_HEAD' | 'STAFF';

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';

export type NotificationTriggerType = 'MANUAL_REVIEW' | 'STATUS_DONE' | 'STATUS_BLOCKED';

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

export interface TaskNotificationRecord {
  id: string;
  task_id: string;
  recipient_id: string;
  sender_id: string | null;
  trigger_type: NotificationTriggerType;
  message: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface StaffWithTaskCount extends StaffRecord {
  linked_task_count: number;
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  SUPER_ADMIN: 'ผู้ดูแลระบบสูงสุด',
  EXECUTIVE: 'ผู้บริหาร',
  OFFICE_HEAD: 'หัวหน้าสำนักงานคณบดี',
  STAFF: 'บุคลากร',
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  SUPER_ADMIN: 'จัดการงานทุกคน จัดการบุคลากรทุกบทบาท ดูประวัติแก้ไข และออกรายงาน (ไม่นับรวมใน KPI สำนักงาน)',
  EXECUTIVE: 'ดูภาพรวม มอบหมายและแก้ไขงานได้ทุกคน พร้อมรับแจ้งเตือนเพื่อตรวจสอบงาน',
  OFFICE_HEAD: 'มอบหมายงานแก่หัวหน้าและบุคลากร (ยกเว้นผู้บริหาร) แจ้งเตือนผู้บริหารตรวจงาน จัดการบุคลากร และดูประวัติแก้ไข',
  STAFF: 'ดูและอัปเดตความคืบหน้าเฉพาะงานที่ได้รับมอบหมายของตนเอง',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: 'รอดำเนินการ',
  IN_PROGRESS: 'กำลังดำเนินการ',
  BLOCKED: 'ติดปัญหา',
  DONE: 'เสร็จสิ้น',
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationTriggerType, string> = {
  MANUAL_REVIEW: 'ขอให้ตรวจสอบ',
  STATUS_DONE: 'งานเสร็จสิ้น',
  STATUS_BLOCKED: 'งานติดปัญหา',
};
