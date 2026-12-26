import {
  TASK_STATUS_LABELS,
  type StaffRecord,
  type TaskRecord,
} from '../../types/database';
import { computeTaskSummary, isTaskOverdue, type StaffMetrics } from '../../utils/metrics';
import type { ReportScope } from '../../utils/reportFilter';
import { formatThaiDate } from '../../utils/thaiDate';

interface PrintableReportProps {
  scope: ReportScope;
  selectedStaff: StaffRecord | null;
  periodLabel: string;
  statusFilterLabel: string;
  generatedDateThai: string;
  todayBangkokIso: string;
  tasks: TaskRecord[];
  staffById: Map<string, StaffRecord>;
  perStaffSummary: StaffMetrics[];
}

export function PrintableReport({
  scope,
  selectedStaff,
  periodLabel,
  statusFilterLabel,
  generatedDateThai,
  todayBangkokIso,
  tasks,
  staffById,
  perStaffSummary,
}: PrintableReportProps) {
  const summary = computeTaskSummary(tasks, todayBangkokIso);

  return (
    <article className="print-sheet mx-auto max-w-[210mm] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm sm:p-8">
      {/* Official Government Header */}
      <header className="print-avoid-break border-b-2 border-[#0F2942] pb-4 text-center">
        <h1 className="text-xl font-bold text-[#0F2942] sm:text-2xl">
          รายงานผลการปฏิบัติงาน
        </h1>
        <p className="mt-1 text-sm font-semibold text-slate-800 sm:text-base">
          สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี
        </p>

        <dl className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left text-xs sm:grid-cols-2">
          <div>
            <dt className="inline font-semibold text-slate-600">ขอบเขตรายงาน: </dt>
            <dd className="inline font-medium text-slate-900">
              {scope === 'OVERVIEW'
                ? 'ภาพรวมสำนักงาน (รวมบุคลากรที่ปิดใช้งานย้อนหลัง)'
                : selectedStaff
                  ? `${selectedStaff.full_name} — ${selectedStaff.position}${selectedStaff.position_level ? ` (${selectedStaff.position_level})` : ''} · ${selectedStaff.unit}${!selectedStaff.is_active ? ' [ปิดใช้งาน]' : ''}`
                  : '-'}
            </dd>
          </div>
          <div>
            <dt className="inline font-semibold text-slate-600">ช่วงเวลา (อิงกำหนดส่ง): </dt>
            <dd className="inline font-medium text-slate-900">{periodLabel}</dd>
          </div>
          <div>
            <dt className="inline font-semibold text-slate-600">เงื่อนไขสถานะ: </dt>
            <dd className="inline font-medium text-slate-900">{statusFilterLabel}</dd>
          </div>
          <div>
            <dt className="inline font-semibold text-slate-600">วันที่ออกรายงาน: </dt>
            <dd className="inline font-medium text-slate-900">{generatedDateThai}</dd>
          </div>
        </dl>
      </header>

      {/* Summary Statistics Table */}
      <section className="print-avoid-break mt-5">
        <h2 className="mb-2 text-sm font-bold text-[#0F2942]">1. สรุปสถิติภาพรวม</h2>
        <table className="print-table border border-slate-300 text-center text-xs">
          <thead className="bg-[#0F2942] text-white">
            <tr>
              <th className="border border-slate-300 py-2 font-semibold">งานทั้งหมด</th>
              <th className="border border-slate-300 py-2 font-semibold">รอดำเนินการ</th>
              <th className="border border-slate-300 py-2 font-semibold">กำลังดำเนินการ</th>
              <th className="border border-slate-300 py-2 font-semibold">เสร็จสิ้น</th>
              <th className="border border-slate-300 py-2 font-semibold">ติดปัญหา/เกินกำหนด*</th>
              <th className="border border-slate-300 py-2 font-semibold">% เฉลี่ย</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white text-sm font-bold">
              <td className="border border-slate-300 py-2.5 text-[#0F2942]">{summary.total}</td>
              <td className="border border-slate-300 py-2.5 text-slate-700">{summary.pending}</td>
              <td className="border border-slate-300 py-2.5 text-blue-800">{summary.inProgress}</td>
              <td className="border border-slate-300 py-2.5 text-emerald-700">{summary.done}</td>
              <td className="border border-slate-300 py-2.5 text-red-700">
                {summary.blockedOrOverdue}
              </td>
              <td className="border border-slate-300 py-2.5 text-[#0F2942]">
                {summary.avgProgress === null ? 'ยังไม่มีงาน' : `${summary.avgProgress}%`}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="mt-1 text-[11px] text-slate-500">
          * นับงานไม่ซ้ำ (ติดปัญหา {summary.blocked} งาน / เกินกำหนด {summary.overdue} งาน ณ วันที่{' '}
          {generatedDateThai})
        </p>
      </section>

      {/* Per-Staff Summary Table (Overview scope only) */}
      {scope === 'OVERVIEW' && perStaffSummary.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-bold text-[#0F2942]">
            2. สรุปผลการปฏิบัติงานรายบุคคล (รวมบุคลากรที่ปิดใช้งาน)
          </h2>
          <table className="print-table border border-slate-300 text-xs">
            <colgroup>
              <col style={{ width: '6%' }} />
              <col style={{ width: '28%' }} />
              <col style={{ width: '24%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead className="bg-slate-100 text-slate-800">
              <tr>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">ที่</th>
                <th className="border border-slate-300 px-2 py-2 text-left font-semibold">ชื่อ-สกุล</th>
                <th className="border border-slate-300 px-2 py-2 text-left font-semibold">ตำแหน่ง</th>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">ทั้งหมด</th>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">เสร็จ</th>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">ติดปัญหา/เกิน</th>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">% เฉลี่ย</th>
              </tr>
            </thead>
            <tbody>
              {perStaffSummary.map(({ staff, summary: s }, idx) => (
                <tr key={staff.id} className={staff.is_active ? 'bg-white' : 'bg-slate-50 text-slate-600'}>
                  <td className="border border-slate-300 px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-300 px-2 py-1.5 font-medium">
                    {staff.full_name}
                    {!staff.is_active && (
                      <span className="ml-1 text-[10px] font-semibold text-slate-500">
                        (ปิดใช้งาน)
                      </span>
                    )}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">{staff.position}</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center">{s.total}</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center text-emerald-700">
                    {s.done}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center text-red-700">
                    {s.blockedOrOverdue}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                    {s.avgProgress === null ? 'ยังไม่มีงาน' : `${s.avgProgress}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Detailed Task List Table (repeating thead every page) */}
      <section className="mt-5">
        <h2 className="mb-2 text-sm font-bold text-[#0F2942]">
          {scope === 'OVERVIEW' ? '3.' : '2.'} รายการงานพร้อมความคืบหน้าและหมายเหตุ ({tasks.length}{' '}
          รายการ)
        </h2>

        {tasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            ไม่พบรายการงานตามเงื่อนไขที่เลือก
          </div>
        ) : (
          <table className="print-table border border-slate-300 text-xs">
            <colgroup>
              <col style={{ width: '5%' }} />
              <col style={{ width: scope === 'OVERVIEW' ? '28%' : '36%' }} />
              {scope === 'OVERVIEW' && <col style={{ width: '16%' }} />}
              <col style={{ width: '12%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: scope === 'OVERVIEW' ? '21%' : '29%' }} />
            </colgroup>
            <thead className="bg-slate-100 text-slate-800">
              <tr>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">ที่</th>
                <th className="border border-slate-300 px-2 py-2 text-left font-semibold">
                  ชื่องาน / รายละเอียด
                </th>
                {scope === 'OVERVIEW' && (
                  <th className="border border-slate-300 px-2 py-2 text-left font-semibold">
                    ผู้รับผิดชอบ
                  </th>
                )}
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">
                  กำหนดส่ง (พ.ศ.)
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">สถานะ</th>
                <th className="border border-slate-300 px-2 py-2 text-center font-semibold">%</th>
                <th className="border border-slate-300 px-2 py-2 text-left font-semibold">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task, idx) => {
                const assignee = staffById.get(task.assignee_id);
                const overdue = isTaskOverdue(task, todayBangkokIso);
                return (
                  <tr key={task.id} className={idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                    <td className="border border-slate-300 px-2 py-2 text-center align-top">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 align-top">
                      <p className="font-semibold text-slate-900">{task.title}</p>
                      {task.description && (
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                          {task.description}
                        </p>
                      )}
                    </td>
                    {scope === 'OVERVIEW' && (
                      <td className="border border-slate-300 px-2 py-2 align-top">
                        <p className="font-medium text-slate-900">
                          {assignee?.full_name ?? '-'}
                        </p>
                        {assignee && !assignee.is_active && (
                          <p className="text-[10px] font-semibold text-slate-500">(ปิดใช้งาน)</p>
                        )}
                      </td>
                    )}
                    <td className="border border-slate-300 px-2 py-2 text-center align-top">
                      <p className={overdue ? 'font-semibold text-red-700' : 'text-slate-800'}>
                        {formatThaiDate(task.due_date)}
                      </p>
                      {overdue && (
                        <p className="mt-0.5 text-[10px] font-bold text-red-700">เกินกำหนด</p>
                      )}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-center align-top font-medium">
                      <span
                        className={
                          task.status === 'BLOCKED'
                            ? 'font-bold text-red-700'
                            : task.status === 'DONE'
                              ? 'text-emerald-700'
                              : task.status === 'IN_PROGRESS'
                                ? 'text-blue-800'
                                : 'text-slate-700'
                        }
                      >
                        {TASK_STATUS_LABELS[task.status]}
                      </span>
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-center align-top font-bold text-[#0F2942]">
                      {task.progress}%
                    </td>
                    <td className="border border-slate-300 px-2 py-2 align-top text-[11px] leading-snug text-slate-700">
                      {task.note ?? '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Signature Block (never split across page breaks) */}
      <footer className="print-avoid-break mt-10 grid grid-cols-1 gap-8 pt-4 text-center text-xs sm:grid-cols-3 print:grid-cols-3">
        <div>
          <p className="mb-10 font-semibold text-slate-800">ผู้ปฏิบัติงาน</p>
          <p className="text-slate-600">ลงชื่อ ..........................................</p>
          <p className="mt-2 font-medium text-slate-900">
            ( {scope === 'INDIVIDUAL' && selectedStaff ? selectedStaff.full_name : '..........................................'} )
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600">
            {scope === 'INDIVIDUAL' && selectedStaff ? selectedStaff.position : 'ผู้ปฏิบัติงาน'}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">วันที่ ....... / ....... / ............</p>
        </div>

        <div>
          <p className="mb-10 font-semibold text-slate-800">หัวหน้าสำนักงานคณบดี</p>
          <p className="text-slate-600">ลงชื่อ ..........................................</p>
          <p className="mt-2 font-medium text-slate-900">
            ( .......................................... )
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600">หัวหน้าสำนักงานคณบดี</p>
          <p className="mt-2 text-[11px] text-slate-500">วันที่ ....... / ....... / ............</p>
        </div>

        <div>
          <p className="mb-10 font-semibold text-slate-800">คณบดีหรือผู้บังคับบัญชา</p>
          <p className="text-slate-600">ลงชื่อ ..........................................</p>
          <p className="mt-2 font-medium text-slate-900">
            ( .......................................... )
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600">คณบดีคณะครุศาสตร์</p>
          <p className="mt-2 text-[11px] text-slate-500">วันที่ ....... / ....... / ............</p>
        </div>
      </footer>
    </article>
  );
}
