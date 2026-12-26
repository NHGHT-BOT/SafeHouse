import { CalendarDays, ClipboardList, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../types/database';
import { formatThaiDate } from '../utils/thaiDate';

export function MyTasksPlaceholderPage() {
  const { staff } = useAuth();
  if (!staff) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2942]">งานของฉัน</h1>
          <p className="mt-1 text-sm text-slate-600">
            {staff.full_name} · {staff.position} ({ROLE_LABELS[staff.role]})
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-xl bg-slate-100 px-3.5 py-2 text-sm font-medium text-slate-700 sm:self-auto">
          <CalendarDays className="h-4 w-4 text-blue-700" aria-hidden="true" />
          <span>{formatThaiDate(new Date())}</span>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5 text-[#0F2942]">
          <ClipboardList className="h-5 w-5 text-blue-700" aria-hidden="true" />
          <h2 className="text-base font-bold">ยืนยันตัวตนเรียบร้อยแล้ว</h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          {ROLE_DESCRIPTIONS[staff.role]} หน้าแสดงและอัปเดตความคืบหน้างานแบบ Real-time
          จะถูกพัฒนาต่อในเฟส 3
        </p>
        <div className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>ตั้งรหัสผ่านส่วนตัวเรียบร้อย พร้อมใช้งาน</span>
        </div>
      </section>
    </div>
  );
}
