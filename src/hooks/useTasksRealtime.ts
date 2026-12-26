import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import type { StaffRecord, TaskRecord } from '../types/database';

export type RealtimeStatus = 'CONNECTING' | 'SUBSCRIBED' | 'DISCONNECTED';

interface UseTasksRealtimeOptions {
  enabled?: boolean;
  channelKey: string;
}

export function useTasksRealtime({ enabled = true, channelKey }: UseTasksRealtimeOptions) {
  const [staffList, setStaffList] = useState<StaffRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('CONNECTING');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async (showLoading = false) => {
    if (!enabled) return;
    if (showLoading) setLoading(true);
    setError(null);

    const [staffRes, tasksRes] = await Promise.all([
      supabase
        .from('staff')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('full_name', { ascending: true }),
      supabase
        .from('tasks')
        .select('*')
        .eq('is_deleted', false)
        .order('due_date', { ascending: true }),
    ]);

    if (staffRes.error || tasksRes.error) {
      setError('ไม่สามารถโหลดข้อมูลงานและบุคลากรได้ กรุณาลองใหม่อีกครั้ง');
      setLoading(false);
      return;
    }

    setStaffList((staffRes.data ?? []) as StaffRecord[]);
    setTasks((tasksRes.data ?? []) as TaskRecord[]);
    setLastUpdatedAt(new Date());
    setLoading(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void loadData(true);

    const scheduleRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        void loadData(false);
      }, 200);
    };

    const instanceId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);

    const channel = supabase
      .channel(`safehouse-live-${channelKey}-${instanceId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff' },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('SUBSCRIBED');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('DISCONNECTED');
        } else {
          setRealtimeStatus('CONNECTING');
        }
      });

    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [enabled, channelKey, loadData]);

  return {
    staffList,
    tasks,
    loading,
    error,
    realtimeStatus,
    lastUpdatedAt,
    refresh: () => loadData(false),
  };
}
