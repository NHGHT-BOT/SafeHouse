import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import type { StaffRecord } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  staff: StaffRecord | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshStaff: () => Promise<StaffRecord | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<StaffRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadStaffForSession = useCallback(async (activeSession: Session | null): Promise<StaffRecord | null> => {
    if (!activeSession?.user?.id) {
      setStaff(null);
      return null;
    }

    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('auth_user_id', activeSession.user.id)
      .maybeSingle();

    if (error || !data || !data.is_active) {
      await supabase.auth.signOut();
      setSession(null);
      setStaff(null);
      setAuthError('บัญชีนี้ถูกระงับการใช้งานหรือไม่พบข้อมูลบุคลากรในระบบ กรุณาติดต่อหัวหน้าสำนักงานคณบดี');
      return null;
    }

    const record = data as StaffRecord;
    setStaff(record);
    setAuthError(null);
    return record;
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadStaffForSession(data.session);
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (!nextSession) {
        setStaff(null);
        setLoading(false);
        return;
      }
      void loadStaffForSession(nextSession).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadStaffForSession]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isSupabaseConfigured) {
        return { ok: false, error: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase' };
      }

      setAuthError(null);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.session) {
        const msg = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกระงับการใช้งาน';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      setSession(data.session);
      const record = await loadStaffForSession(data.session);
      if (!record) {
        return {
          ok: false,
          error: 'บัญชีนี้ถูกระงับการใช้งานหรือไม่พบข้อมูลบุคลากรในระบบ กรุณาติดต่อหัวหน้าสำนักงานคณบดี',
        };
      }
      return { ok: true };
    },
    [loadStaffForSession],
  );

  const signOut = useCallback(async () => {
    setAuthError(null);
    await supabase.auth.signOut();
    setSession(null);
    setStaff(null);
  }, []);

  const refreshStaff = useCallback(async (): Promise<StaffRecord | null> => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    return await loadStaffForSession(data.session);
  }, [loadStaffForSession]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        session,
        staff,
        loading,
        authError,
        clearAuthError,
        signIn,
        signOut,
        refreshStaff,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
