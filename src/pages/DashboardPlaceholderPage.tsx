import { Link } from 'react-router-dom';
import { CalendarDays, LayoutDashboard, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../types/database';
import { formatThaiDate } from '../utils/thaiDate';

export function DashboardPlaceholderPage() {
  const { staff } = useAuth();
  if (!staff) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2942]">ภาพรวมการปฏิบัติงาน</h1>
          <p className="mt-1 text-sm text-slate-600">
            ยินดีต้อนรับ {staff.full_name} ({ROLE_LABELS[staff.role]})
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-xl bg-slate-100 px-3.5 py-2 text-sm font-medium text-slate-700 sm:self-auto">
          <CalendarDays className="h-4 w-4 text-blue-700" aria-hidden="true" />
          <span>{formatThaiDate(new Date())}</span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2.5 text-[#0F2942]">
            <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="text-base font-bold">สิทธิ์การใช้งานของคุณ</h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">
            {ROLE_DESCRIPTIONS[staff.role]}
          </p>
          <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">ตำแหน่ง</dt>
              <dd className="font-medium text-slate-900">
                {staff.position}
                {staff.position_level ? ` (${staff.position_level})` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">หน่วยงาน</dt>
              <dd className="font-medium text-slate-900">{staff.unit}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">อีเมล</dt>
              <dd className="font-medium text-slate-900">{staff.email}</dd>
            </div>
          </dl>
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-blue-200 bg-blue-50/70 p-6">
          <div>
            <div className="flex items-center gap-2.5 text-[#0F2942]">
              <LayoutDashboard className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h2 className="text-base font-bold">สถานะการพัฒนา: เฟส 2</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              ระบบเข้าสู่ระบบ การบังคับเปลี่ยนรหัสผ่านครั้งแรก และการจัดการบุคลากรพร้อมใช้งานแล้ว
              (เกจภาพรวม แถบเปรียบเทียบ การ์ดรายบุคคล และการจัดการงานแบบ Realtime จะเพิ่มในเฟส 3)
            </p>
          </div>
          {staff.role === 'OFFICE_HEAD' && (
            <Link
              to="/staff"
              className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#173A5C]"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>ไปที่หน้าจัดการบุคลากร</span>
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
