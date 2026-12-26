import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  ClipboardList,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useExecutiveNotifications } from '../../hooks/useExecutiveNotifications';
import { ROLE_LABELS } from '../../types/database';
import { NotificationBell } from './NotificationBell';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { staff, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const showExecutiveNotifications = Boolean(
    staff && staff.role === 'EXECUTIVE' && !staff.must_change_password,
  );
  const executiveNotifications = useExecutiveNotifications({
    enabled: showExecutiveNotifications,
    recipientId: staff?.id ?? null,
  });

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  if (!staff) return <>{children}</>;

  const navItems: Array<{ to: string; label: string; icon: React.ReactNode }> = [];
  if (!staff.must_change_password) {
    if (staff.role === 'STAFF') {
      navItems.push({
        to: '/my-tasks',
        label: 'งานของฉัน',
        icon: <ClipboardList className="h-4 w-4" aria-hidden="true" />,
      });
    } else {
      navItems.push({
        to: '/dashboard',
        label: 'ภาพรวมงาน',
        icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
      });
    }

    navItems.push({
      to: '/reports',
      label: 'รายงาน',
      icon: <FileText className="h-4 w-4" aria-hidden="true" />,
    });

    if (staff.role === 'OFFICE_HEAD' || staff.role === 'SUPER_ADMIN') {
      navItems.push({
        to: '/staff',
        label: 'จัดการบุคลากร',
        icon: <Users className="h-4 w-4" aria-hidden="true" />,
      });
    }
  }

  navItems.push({
    to: '/change-password',
    label: 'เปลี่ยนรหัสผ่าน',
    icon: <KeyRound className="h-4 w-4" aria-hidden="true" />,
  });

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <header className="no-print sticky top-0 z-30 border-b border-slate-800 bg-[#0F2942] text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600/90 text-white shadow-inner">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight sm:text-base">
                ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน
              </p>
              <p className="truncate text-xs text-sky-200">
                สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี
              </p>
            </div>
          </div>

          {/* Desktop nav */}
          <nav aria-label="เมนูหลัก" className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Desktop user controls */}
          <div className="hidden items-center gap-3 lg:flex">
            {showExecutiveNotifications && (
              <NotificationBell
                notifications={executiveNotifications.notifications}
                unreadCount={executiveNotifications.unreadCount}
                loading={executiveNotifications.loading}
                markAsRead={executiveNotifications.markAsRead}
                markAllAsRead={executiveNotifications.markAllAsRead}
              />
            )}
            <div className="text-right">
              <p className="text-sm font-semibold leading-tight text-white">{staff.full_name}</p>
              <p className="text-xs text-sky-200">{ROLE_LABELS[staff.role]}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-white/20"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>ออกจากระบบ</span>
            </button>
          </div>

          {/* Mobile controls */}
          <div className="flex items-center gap-2 lg:hidden">
            {showExecutiveNotifications && (
              <NotificationBell
                notifications={executiveNotifications.notifications}
                unreadCount={executiveNotifications.unreadCount}
                loading={executiveNotifications.loading}
                markAsRead={executiveNotifications.markAsRead}
                markAllAsRead={executiveNotifications.markAllAsRead}
              />
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-menu"
              aria-label={mobileMenuOpen ? 'ปิดเมนูนำทาง' : 'เปิดเมนูนำทาง'}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu panel */}
        {mobileMenuOpen && (
          <div id="mobile-nav-menu" className="border-t border-white/15 bg-[#0A1C2E] px-4 py-3 lg:hidden">
            <div className="mb-3 rounded-lg bg-white/10 px-3 py-2">
              <p className="text-sm font-semibold text-white">{staff.full_name}</p>
              <p className="text-xs text-sky-200">
                {ROLE_LABELS[staff.role]} · {staff.unit}
              </p>
            </div>
            <nav aria-label="เมนูมือถือ" className="flex flex-col gap-1">
              {navItems.map((item) => {
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-1 inline-flex min-h-[44px] items-center gap-2.5 rounded-lg border border-white/20 px-3 text-left text-sm font-medium text-white hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>ออกจากระบบ</span>
              </button>
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
