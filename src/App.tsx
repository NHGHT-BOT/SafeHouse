import React, { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage, type DashboardDemoData } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MyTasksPage, type MyTasksDemoData } from './pages/MyTasksPage';
import { ReportsPage, type ReportsDemoData } from './pages/ReportsPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import type { StaffRole } from './types/database';

function FullScreenLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 text-slate-600">
      <p className="text-sm font-medium">กำลังตรวจสอบสิทธิ์การใช้งาน...</p>
    </div>
  );
}

function HomeRedirect() {
  const { staff, loading } = useAuth();
  if (loading) return <FullScreenLoading />;
  if (!staff) return <Navigate to="/login" replace />;
  if (staff.must_change_password) return <Navigate to="/change-password" replace />;
  return <Navigate to={staff.role === 'STAFF' ? '/my-tasks' : '/dashboard'} replace />;
}

function ProtectedRoute({
  children,
  allowedRoles,
  allowPasswordChangePending = false,
}: {
  children: React.ReactNode;
  allowedRoles?: StaffRole[];
  allowPasswordChangePending?: boolean;
}) {
  const { staff, loading } = useAuth();
  if (loading) return <FullScreenLoading />;
  if (!staff) return <Navigate to="/login" replace />;

  if (staff.must_change_password && !allowPasswordChangePending) {
    return <Navigate to="/change-password" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(staff.role)) {
    return <Navigate to={staff.role === 'STAFF' ? '/my-tasks' : '/dashboard'} replace />;
  }

  return <AppLayout>{children}</AppLayout>;
}

function LoginRoute() {
  const { staff, loading } = useAuth();
  if (loading) return <FullScreenLoading />;
  if (staff) return <HomeRedirect />;
  return <LoginPage />;
}

// Dev-only preview wrappers (excluded from production build by Vite dead-code elimination)
function DevDashboardPreview() {
  const [data, setData] = useState<DashboardDemoData | null>(null);
  useEffect(() => {
    void import('./dev/demoPreviewData').then((mod) => {
      setData({
        role: 'OFFICE_HEAD',
        staffId: mod.DEMO_PREVIEW_STAFF[0].id,
        staffList: mod.DEMO_PREVIEW_STAFF,
        tasks: mod.DEMO_PREVIEW_TASKS,
      });
    });
  }, []);
  if (!data) return <FullScreenLoading />;
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="no-print bg-[#0F2942] px-4 py-3 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-bold sm:text-base">ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน</p>
          <p className="text-xs text-sky-200">สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี (โหมดตัวอย่าง UI)</p>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <DashboardPage demoData={data} />
      </main>
    </div>
  );
}

function DevMyTasksPreview() {
  const [data, setData] = useState<MyTasksDemoData | null>(null);
  useEffect(() => {
    void import('./dev/demoPreviewData').then((mod) => {
      const targetStaff = mod.DEMO_PREVIEW_STAFF[1];
      setData({
        staff: targetStaff,
        tasks: mod.DEMO_PREVIEW_TASKS.filter((t) => t.assignee_id === targetStaff.id),
      });
    });
  }, []);
  if (!data) return <FullScreenLoading />;
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="no-print bg-[#0F2942] px-4 py-3 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-bold sm:text-base">ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน</p>
          <p className="text-xs text-sky-200">สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี (โหมดตัวอย่าง UI)</p>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <MyTasksPage demoData={data} />
      </main>
    </div>
  );
}

function DevReportsPreview() {
  const [data, setData] = useState<ReportsDemoData | null>(null);
  useEffect(() => {
    void import('./dev/demoReportData').then((mod) => {
      setData({
        role: 'OFFICE_HEAD',
        staffId: mod.DEMO_REPORT_STAFF[0].id,
        staffList: mod.DEMO_REPORT_STAFF,
        tasks: mod.DEMO_REPORT_TASKS,
      });
    });
  }, []);
  if (!data) return <FullScreenLoading />;
  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <header className="no-print bg-[#0F2942] px-4 py-3 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-bold sm:text-base">ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน</p>
          <p className="text-xs text-sky-200">สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี (โหมดตัวอย่างรายงาน 32 รายการ)</p>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <ReportsPage demoData={data} />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route
            path="/change-password"
            element={
              <ProtectedRoute allowPasswordChangePending>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'EXECUTIVE', 'OFFICE_HEAD']}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-tasks"
            element={
              <ProtectedRoute allowedRoles={['STAFF']}>
                <MyTasksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'EXECUTIVE', 'OFFICE_HEAD', 'STAFF']}>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'OFFICE_HEAD']}>
                <StaffManagementPage />
              </ProtectedRoute>
            }
          />
          {import.meta.env.DEV && (
            <>
              <Route path="/preview/dashboard" element={<DevDashboardPreview />} />
              <Route path="/preview/my-tasks" element={<DevMyTasksPreview />} />
              <Route path="/preview/reports" element={<DevReportsPreview />} />
            </>
          )}
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
}
