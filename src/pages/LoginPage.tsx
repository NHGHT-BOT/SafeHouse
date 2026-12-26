import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Building2, Eye, EyeOff, Lock, LogIn } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabaseClient';

export function LoginPage() {
  const { signIn, authError, clearAuthError } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage = localError ?? authError;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!email.trim() || !password) {
      setLocalError('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn(email, password);
      if (result.ok) {
        navigate('/', { replace: true });
      } else if (result.error) {
        setLocalError(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-[#0F2942] via-[#173A5C] to-[#1E4D78] px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl">
        <div className="bg-[#0F2942] px-6 py-7 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 shadow-lg">
            <Building2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold leading-snug">
            ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน
          </h1>
          <p className="mt-1 text-sm text-sky-200">
            สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี
          </p>
        </div>

        <div className="px-6 py-7 sm:px-8">
          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              <p className="min-w-0 break-words">
                ยังไม่ได้ตั้งค่า{' '}
                <code className="break-all font-mono font-semibold">VITE_SUPABASE_URL</code>{' '}
                และ{' '}
                <code className="break-all font-mono font-semibold">VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
                ในสภาพแวดล้อมนี้ (หน้านี้แสดงผลตัวอย่าง UI)
              </p>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" aria-labelledby="login-heading">
            <h2 id="login-heading" className="text-lg font-bold text-[#0F2942]">
              เข้าสู่ระบบ
            </h2>

            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-semibold text-slate-700">
                อีเมลบุคลากร <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder="name@tru.ac.th"
                className="min-h-[48px] w-full rounded-xl border border-slate-400 bg-white px-3.5 py-2.5 text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="current-password" className="block text-sm font-semibold text-slate-700">
                รหัสผ่าน <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <div className="relative">
                <input
                  id="current-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  placeholder="กรอกรหัสผ่านของคุณ"
                  className="min-h-[48px] w-full rounded-xl border border-slate-400 bg-white py-2.5 pl-3.5 pr-12 text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-blue-600"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-1 inline-flex w-10 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#173A5C] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn className="h-5 w-5" aria-hidden="true" />
              <span>{submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}</span>
            </button>
          </form>

          <div className="mt-6 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <p>
              ระบบนี้ปิดการสมัครสมาชิกด้วยตนเอง หากยังไม่มีบัญชีหรือลืมรหัสผ่าน
              กรุณาติดต่อหัวหน้าสำนักงานคณบดีเพื่อขอรับรหัสผ่านชั่วคราว
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
