import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import apiService from '../services/api';

// Define the Notification interface and EXPORT IT for use in other components
export interface Notification {
  id: string;
  type: 'review' | 'student_comment' | 'teacher_comment' | 'general';
  text: string;
  isRead: boolean;
  createdAt: Date | null;
  studentUid?: string;
  teacherUid?: string;
  teacherEmail?: string;
  studentEmail?: string;
}

export const useNotifications = () => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const { user, role } = useAuth();

  const fetchNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setLoading(false);
      return;
    }

    try {
      const data = await apiService.getNotifications();
      const notifs: Notification[] = (data || []).map((n: Record<string, unknown>) => ({
        id: n.id as string,
        type: (n.type as Notification['type']) || 'general',
        text: (n.text as string) || (n.message as string) || '',
        isRead: (n.isRead as boolean) || false,
        createdAt: n.createdAt ? new Date(n.createdAt as string) : null,
        studentUid: n.studentUid as string | undefined,
        teacherUid: n.teacherUid as string | undefined,
        teacherEmail: n.teacherEmail as string | undefined,
        studentEmail: n.studentEmail as string | undefined,
      }));

      setNotifications(notifs);
      setUnreadCount(notifs.filter(n => !n.isRead).length);
    } catch (error) {
      console.error('Error fetching notifications:', error);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
    // Poll every 30 seconds for new notifications
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [fetchNotifications, role]);

  const markAsRead = async (notificationId: string) => {
    try {
      await apiService.markNotificationRead(notificationId);
      setNotifications(prev =>
        prev.map(n => n.id === notificationId ? { ...n, isRead: true } : n)
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      const unread = notifications.filter(n => !n.isRead);
      await Promise.all(unread.map(n => apiService.markNotificationRead(n.id)));
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (error) {
      console.error('Error marking all notifications as read:', error);
    }
  };

  return {
    notifications,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
  };
};