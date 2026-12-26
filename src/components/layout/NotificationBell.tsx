import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, CheckCircle2 } from 'lucide-react';
import {
  NOTIFICATION_TYPE_LABELS,
  type NotificationTriggerType,
  type TaskNotificationRecord,
} from '../../types/database';
import { formatThaiDate } from '../../utils/thaiDate';

const TYPE_BADGE_CLASS: Record<NotificationTriggerType, string> = {
  MANUAL_REVIEW: 'border-amber-300 bg-amber-50 text-amber-800',
  STATUS_DONE: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  STATUS_BLOCKED: 'border-red-300 bg-red-50 text-red-800',
};

function formatBangkokIsoDate(isoTimestamp: string): string {
  try {
    const dt = new Date(isoTimestamp);
    if (Number.isNaN(dt.getTime())) return isoTimestamp.slice(0, 10);
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

interface NotificationBellProps {
  notifications: TaskNotificationRecord[];
  unreadCount: number;
  loading: boolean;
  markAsRead: (notificationId: string) => Promise<boolean>;
  markAllAsRead: () => Promise<boolean>;
}

export function NotificationBell({
  notifications,
  unreadCount,
  loading,
  markAsRead,
  markAllAsRead,
}: NotificationBellProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleOpenNotification = async (notificationId: string, taskId: string, isRead: boolean) => {
    if (!isRead) {
      await markAsRead(notificationId);
    }
    setOpen(false);
    navigate(`/dashboard?taskId=${encodeURIComponent(taskId)}`);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={
          unreadCount > 0
            ? `การแจ้งเตือน ยังไม่ได้ตรวจสอบ ${unreadCount} รายการ`
            : 'การแจ้งเตือน ไม่มีรายการค้าง'
        }
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="รายการแจ้งเตือนตรวจสอบงาน"
          className="absolute right-0 z-50 mt-2 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl sm:w-[380px]"
        >
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-[#0F2942]">แจ้งเตือนตรวจสอบงาน</p>
              <p className="text-xs text-slate-500">
                {unreadCount > 0 ? `รอรับทราบ ${unreadCount} รายการ` : 'รับทราบครบแล้ว'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>รับทราบทั้งหมด</span>
              </button>
            )}
          </div>

          <div className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">กำลังโหลดแจ้งเตือน...</p>
            ) : notifications.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">ยังไม่มีรายการแจ้งเตือน</p>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className={`p-3.5 transition-colors ${
                    item.is_read ? 'bg-white' : 'bg-sky-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TYPE_BADGE_CLASS[item.trigger_type]}`}
                    >
                      {NOTIFICATION_TYPE_LABELS[item.trigger_type]}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatThaiDate(formatBangkokIsoDate(item.created_at))}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenNotification(item.id, item.task_id, item.is_read)
                    }
                    className="mt-1.5 block w-full text-left text-sm font-medium text-[#0F2942] hover:underline"
                  >
                    {item.message || 'คลิกเพื่อเปิดดูรายการงาน'}
                  </button>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenNotification(item.id, item.task_id, item.is_read)
                      }
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      เปิดดูงาน
                    </button>
                    {item.is_read ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        รับทราบแล้ว
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void markAsRead(item.id)}
                        className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>ตรวจสอบแล้ว</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
