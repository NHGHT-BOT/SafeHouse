import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabaseClient';

export function ChangePasswordPage() {
  const { staff, refreshStaff } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isForced = Boolean(staff?.must_change_password);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!currentPassword || !newPassword) {
      setErrorMsg('กรุณากรอกรหัสผ่านปัจจุบันและรหัสผ่านใหม่ให้ครบถ้วน');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร');
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMsg('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>(
        'change-password',
        {
          body: {
            current_password: currentPassword,
            new_password: newPassword,
          },
        },
      );

      if (error || !data?.ok) {
        let message = data?.error ?? 'ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาตรวจสอบรหัสผ่านปัจจุบัน';
        if (error && 'context' in error && error.context instanceof Response) {
          try {
            const payload = (await error.context.json()) as { error?: string };
            if (payload?.error) message = payload.error;
          } catch {
            // Keep default message
          }
        }
        setErrorMsg(message);
        return;
      }

      // Refresh session with the new password so JWT remains valid
      if (staff?.email) {
        await supabase.auth.signInWithPassword({
          email: staff.email,
          password: newPassword,
        });
      }

      const updated = await refreshStaff();
      setCurrentPassword('');
      setNewPassword('');
      setSuccessMsg('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว');

      if (updated) {
        const target = updated.role === 'STAFF' ? '/my-tasks' : '/dashboard';
        setTimeout(() => navigate(target, { replace: true }), 600);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-4">
      {isForced && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-xs"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-bold">จำเป็นต้องเปลี่ยนรหัสผ่านก่อนเริ่มใช้งาน</p>
            <p className="mt-0.5 text-amber-900">
              เนื่องจากเป็นการเข้าสู่ระบบครั้งแรกหรือมีการรีเซ็ตรหัสผ่าน
              ระบบจึงล็อกการเข้าถึงข้อมูลทั้งหมดจนกว่าคุณจะตั้งรหัสผ่านใหม่สำเร็จ
            </p>
          </div>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h1 className="text-lg font-bold text-[#0F2942]">
              {isForced ? 'ตั้งรหัสผ่านใหม่ (บังคับครั้งแรก)' : 'เปลี่ยนรหัสผ่าน'}
            </h1>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-6">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <p>{errorMsg}</p>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
              <p>{successMsg}</p>
            </div>
          )}

          {/* Hidden username field for password managers */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={staff?.email ?? ''}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
          />

          <div className="space-y-1.5">
            <label htmlFor="pw-current" className="block text-sm font-semibold text-slate-700">
              รหัสผ่านปัจจุบัน (หรือรหัสผ่านชั่วคราว){' '}
              <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="pw-current"
                name="current_password"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="next"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-400 bg-white py-2.5 pl-3.5 pr-12 text-slate-900 focus:border-blue-600"
              />
              <button
                type="button"
                aria-pressed={showCurrent}
                aria-label={showCurrent ? 'ซ่อนรหัสผ่านปัจจุบัน' : 'แสดงรหัสผ่านปัจจุบัน'}
                onClick={() => setShowCurrent((prev) => !prev)}
                className="absolute inset-y-0 right-1 inline-flex w-10 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800"
              >
                {showCurrent ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pw-new" className="block text-sm font-semibold text-slate-700">
              รหัสผ่านใหม่ <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="pw-new"
                name="new_password"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="done"
                minLength={8}
                required
                aria-describedby="pw-new-hint"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-slate-400 bg-white py-2.5 pl-3.5 pr-12 text-slate-900 focus:border-blue-600"
              />
              <button
                type="button"
                aria-pressed={showNew}
                aria-label={showNew ? 'ซ่อนรหัสผ่านใหม่' : 'แสดงรหัสผ่านใหม่'}
                onClick={() => setShowNew((prev) => !prev)}
                className="absolute inset-y-0 right-1 inline-flex w-10 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800"
              >
                {showNew ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p id="pw-new-hint" className="text-xs text-slate-600">
              ความยาวอย่างน้อย 8 ตัวอักษร แนะนำให้ผสมตัวพิมพ์ใหญ่ พิมพ์เล็ก และตัวเลข (สามารถวางรหัสผ่านจาก Password Manager ได้)
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <KeyRound className="h-5 w-5" aria-hidden="true" />
            <span>{submitting ? 'กำลังบันทึกรหัสผ่านใหม่...' : 'บันทึกรหัสผ่านใหม่'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
