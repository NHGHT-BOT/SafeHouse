import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPlaceholderPage } from './pages/DashboardPlaceholderPage';
import { LoginPage } from './pages/LoginPage';
import { MyTasksPlaceholderPage } from './pages/MyTasksPlaceholderPage';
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
              <ProtectedRoute allowedRoles={['EXECUTIVE', 'OFFICE_HEAD']}>
                <DashboardPlaceholderPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-tasks"
            element={
              <ProtectedRoute allowedRoles={['STAFF']}>
                <MyTasksPlaceholderPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff"
            element={
              <ProtectedRoute allowedRoles={['OFFICE_HEAD']}>
                <StaffManagementPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
}
