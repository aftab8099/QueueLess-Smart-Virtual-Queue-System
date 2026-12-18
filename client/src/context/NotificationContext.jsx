import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "./AuthContext";
import { useSocketContext } from "./SocketContext";
import { useToast } from "./ToastContext";
import {
  deleteNotification as deleteNotificationApi,
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notificationService";

const NotificationContext = createContext(null);

// Types that also deserve an immediate toast when they arrive live.
// (Token called/completed already toast via SocketContext queue
// events, so they are not repeated here.)
const TOAST_TYPES = new Set(["announcement", "counter_changed", "token_skipped"]);

/**
 * Persistent notification state (Phase 8): unread badge + latest
 * list for the header bell, kept live via the notification:new
 * socket event and reconciled from REST on login/reconnect.
 * Notifications themselves live in MongoDB and survive refresh.
 */
export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { socket, reconnectCount } = useSocketContext();
  const { toastInfo } = useToast();
  const [unreadCount, setUnreadCount] = useState(0);
  const [latest, setLatest] = useState([]);
  // Ids already applied from notification:new, so a duplicate socket
  // delivery cannot double-count the badge or re-toast. Bounded.
  const seenIdsRef = useRef(new Set());
  const toastRef = useRef(toastInfo);
  toastRef.current = toastInfo;

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [count, data] = await Promise.all([
        fetchUnreadCount(),
        fetchNotifications({ page: 1, limit: 8 }),
      ]);
      setUnreadCount(count);
      const seen = new Set();
      const deduped = (data.notifications || []).filter((n) => {
        if (!n || seen.has(n.id)) return false;
        seen.add(n.id);
        return true;
      });
      deduped.forEach((n) => seenIdsRef.current.add(n.id));
      setLatest(deduped);
    } catch {
      // Bell is non-critical; keep last known state.
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setLatest([]);
      seenIdsRef.current = new Set();
      return;
    }
    refresh();
  }, [user, refresh, reconnectCount]);

  useEffect(() => {
    if (!socket || !user) return undefined;
    const onNotification = (payload) => {
      if (!payload || !payload.notification) return;
      const { id } = payload.notification;
      if (id && seenIdsRef.current.has(id)) {
        // Duplicate delivery: only trust an explicit server count.
        if (typeof payload.unreadCount === "number") {
          setUnreadCount(payload.unreadCount);
        }
        return;
      }
      if (id) {
        seenIdsRef.current.add(id);
        if (seenIdsRef.current.size > 200) {
          seenIdsRef.current = new Set([...seenIdsRef.current].slice(-100));
        }
      }
      if (typeof payload.unreadCount === "number") {
        setUnreadCount(payload.unreadCount);
      } else {
        setUnreadCount((count) => count + 1);
      }
      setLatest((current) =>
        [payload.notification, ...current.filter((n) => n.id !== payload.notification.id)].slice(0, 8)
      );
      if (TOAST_TYPES.has(payload.notification.type)) {
        toastRef.current(
          `${payload.notification.title} — ${payload.notification.message}`
        );
      }
    };
    socket.on("notification:new", onNotification);
    return () => socket.off("notification:new", onNotification);
  }, [socket, user]);

  const markRead = useCallback(async (id) => {
    const data = await markNotificationRead(id);
    if (data && typeof data.unreadCount === "number") {
      setUnreadCount(data.unreadCount);
    } else {
      setUnreadCount((count) => Math.max(0, count - 1));
    }
    setLatest((current) =>
      current.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    return data;
  }, []);

  const markAllRead = useCallback(async () => {
    const data = await markAllNotificationsRead();
    setUnreadCount(
      data && typeof data.unreadCount === "number" ? data.unreadCount : 0
    );
    setLatest((current) => current.map((n) => ({ ...n, isRead: true })));
    return data;
  }, []);

  const remove = useCallback(async (id) => {
    const data = await deleteNotificationApi(id);
    if (data && typeof data.unreadCount === "number") {
      setUnreadCount(data.unreadCount);
    }
    setLatest((current) => current.filter((n) => n.id !== id));
    return data;
  }, []);

  const value = useMemo(
    () => ({ unreadCount, latest, refresh, markRead, markAllRead, remove }),
    [unreadCount, latest, refresh, markRead, markAllRead, remove]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within NotificationProvider");
  }
  return context;
}
