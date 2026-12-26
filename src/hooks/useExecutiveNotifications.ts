import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import type { TaskNotificationRecord } from '../types/database';

interface UseExecutiveNotificationsOptions {
  enabled: boolean;
  recipientId: string | null;
}

export function useExecutiveNotifications({
  enabled,
  recipientId,
}: UseExecutiveNotificationsOptions) {
  const [notifications, setNotifications] = useState<TaskNotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled || !recipientId) {
      setNotifications([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('task_notifications')
        .select('*')
        .eq('recipient_id', recipientId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (!error && data) {
        setNotifications(data as TaskNotificationRecord[]);
      }
    } finally {
      setLoading(false);
    }
  }, [enabled, recipientId]);

  useEffect(() => {
    if (!enabled || !recipientId) {
      setNotifications([]);
      return;
    }

    void refresh();

    const instanceId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);

    const channel = supabase
      .channel(`exec-notifications-${recipientId}-${instanceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'task_notifications',
          filter: `recipient_id=eq.${recipientId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as TaskNotificationRecord;
            setNotifications((prev) => {
              if (prev.some((n) => n.id === incoming.id)) return prev;
              return [incoming, ...prev].slice(0, 30);
            });
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as TaskNotificationRecord;
            setNotifications((prev) =>
              prev.map((n) => (n.id === updated.id ? updated : n)),
            );
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as Partial<TaskNotificationRecord>;
            if (removed.id) {
              setNotifications((prev) => prev.filter((n) => n.id !== removed.id));
            }
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, recipientId, refresh]);

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!enabled || !recipientId) return false;
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('task_notifications')
        .update({ is_read: true, read_at: nowIso })
        .eq('id', notificationId)
        .eq('recipient_id', recipientId);

      if (error) return false;
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notificationId ? { ...n, is_read: true, read_at: nowIso } : n,
        ),
      );
      return true;
    },
    [enabled, recipientId],
  );

  const markAllAsRead = useCallback(async () => {
    if (!enabled || !recipientId) return false;
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('task_notifications')
      .update({ is_read: true, read_at: nowIso })
      .eq('recipient_id', recipientId)
      .eq('is_read', false);

    if (error) return false;
    setNotifications((prev) =>
      prev.map((n) => (n.is_read ? n : { ...n, is_read: true, read_at: nowIso })),
    );
    return true;
  }, [enabled, recipientId]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return {
    notifications,
    unreadCount,
    loading,
    refresh,
    markAsRead,
    markAllAsRead,
  };
}
