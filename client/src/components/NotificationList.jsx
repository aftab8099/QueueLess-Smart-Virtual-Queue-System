import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Megaphone,
  MonitorSmartphone,
  SkipForward,
  Ticket,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import Button from "./Button";
import Card from "./Card";
import EmptyState from "./EmptyState";
import ErrorDisplay from "./ErrorDisplay";
import { PageHeader, Pagination } from "./FormControls";
import Modal from "./Modal";
import { CardSkeleton } from "./Skeleton";
import { useNotifications } from "../context/NotificationContext";
import { useToast } from "../context/ToastContext";
import { normalizeApiError } from "../services/api";
import { fetchNotifications } from "../services/notificationService";
import useQueueRealtime from "../hooks/useQueueRealtime";
import { formatRelativeTime } from "../utils/formatDate";

const TYPE_ICONS = {
  queue_joined: Ticket,
  position_updated: TrendingUp,
  token_called: BellRing,
  token_completed: CheckCircle2,
  token_cancelled: XCircle,
  token_skipped: SkipForward,
  counter_changed: MonitorSmartphone,
  announcement: Megaphone,
  system: Bell,
};

export function NotificationTypeIcon({ type, className = "h-5 w-5" }) {
  const Icon = TYPE_ICONS[type] || Bell;
  return <Icon className={className} aria-hidden="true" />;
}

/**
 * Persistent notification history (Phase 8), shared by the user,
 * staff and admin routes. Data is real MongoDB notifications;
 * new ones arrive live via notification:new and the list refetches.
 */
export default function NotificationList() {
  const { unreadCount, markRead, markAllRead, remove, refresh } = useNotifications();
  const { toastSuccess, toastError } = useToast();
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("all"); // all | unread
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await fetchNotifications({
          page,
          limit: 10,
          unreadOnly: filter === "unread",
        });
        const seen = new Set();
        setNotifications(
          (data.notifications || []).filter((n) => {
            if (!n || seen.has(n.id)) return false;
            seen.add(n.id);
            return true;
          })
        );
        setPagination(data.pagination);
        setError("");
      } catch (err) {
        if (!silent) {
          setError(normalizeApiError(err, "Could not load notifications.").message);
        }
      } finally {
        setLoading(false);
      }
    },
    [page, filter]
  );

  useEffect(() => {
    load();
  }, [load]);

  useQueueRealtime(
    { "notification:new": () => load(true) },
    { onReconnect: () => load(true) }
  );

  const handleMarkRead = async (notification) => {
    if (notification.isRead || busyId) return;
    setBusyId(notification.id);
    try {
      await markRead(notification.id);
      setNotifications((current) =>
        current.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
      );
    } catch (err) {
      toastError(normalizeApiError(err, "Could not mark as read.").message);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await markAllRead();
      toastSuccess("All notifications marked as read.");
      await load(true);
    } catch (err) {
      toastError(normalizeApiError(err, "Could not mark all as read.").message);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async () => {
    const notification = pendingDelete;
    if (!notification || busyId) return;
    setBusyId(notification.id);
    try {
      await remove(notification.id);
      setPendingDelete(null);
      toastSuccess("Notification deleted.");
      await load(true);
      refresh();
    } catch (err) {
      toastError(normalizeApiError(err, "Could not delete notification.").message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description={
          unreadCount > 0
            ? `You have ${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}.`
            : "Queue updates and announcements, saved for you."
        }
        action={
          <Button variant="secondary" onClick={handleMarkAll} disabled={unreadCount === 0 || markingAll}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {markingAll ? "Marking…" : "Mark all as read"}
          </Button>
        }
      />

      <div className="flex gap-2" role="tablist" aria-label="Notification filter">
        {[
          { key: "all", label: "All" },
          { key: "unread", label: `Unread${unreadCount ? ` (${unreadCount})` : ""}` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            onClick={() => {
              setFilter(tab.key);
              setPage(1);
            }}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              filter === tab.key
                ? "bg-primary text-white"
                : "bg-surface text-body ring-1 ring-line hover:text-heading dark:bg-slate-900 dark:ring-slate-800 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <ErrorDisplay title="Notifications unavailable" message={error} onRetry={() => load()} />
      )}

      {loading ? (
        <CardSkeleton className="h-72" />
      ) : notifications.length === 0 ? (
        !error && (
          <Card>
            <EmptyState
              icon={Bell}
              title={filter === "unread" ? "No unread notifications" : "No notifications yet"}
              description="Token updates, counter changes and announcements will appear here and stay saved after you log out."
            />
          </Card>
        )
      ) : (
        <Card className="divide-y divide-line dark:divide-slate-800">
          {notifications.map((notification) => (
            <div
              key={notification.id}
              className={`flex items-start gap-3.5 px-5 py-4 sm:px-6 ${
                notification.isRead ? "" : "bg-indigo-50/60 dark:bg-indigo-500/5"
              }`}
            >
              <span
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  notification.isRead
                    ? "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    : "bg-primary/10 text-primary dark:bg-indigo-500/15 dark:text-indigo-300"
                }`}
              >
                <NotificationTypeIcon type={notification.type} />
              </span>
              <button
                type="button"
                disabled={busyId === notification.id}
                onClick={() => handleMarkRead(notification)}
                className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
                aria-label={
                  notification.isRead
                    ? notification.title
                    : `Mark as read: ${notification.title}`
                }
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-sm ${
                      notification.isRead
                        ? "font-medium text-heading dark:text-slate-200"
                        : "font-bold text-heading dark:text-white"
                    }`}
                  >
                    {notification.title}
                  </span>
                  {!notification.isRead && (
                    <span className="h-2 w-2 rounded-full bg-primary" aria-label="Unread" />
                  )}
                  <span className="text-xs text-body dark:text-slate-500">
                    {formatRelativeTime(notification.createdAt)}
                  </span>
                </span>
                <span className="mt-0.5 block text-sm leading-relaxed text-body dark:text-slate-400">
                  {notification.message}
                </span>
              </button>
              <button
                type="button"
                disabled={busyId === notification.id}
                onClick={() => setPendingDelete(notification)}
                aria-label={`Delete notification: ${notification.title}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-red-500/10"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </Card>
      )}

      {pagination && pagination.totalPages > 1 && (
        <Pagination pagination={pagination} onPageChange={setPage} />
      )}

      <Modal
        open={Boolean(pendingDelete)}
        onClose={() => !busyId && setPendingDelete(null)}
        title="Delete this notification?"
        description={
          pendingDelete
            ? `"${pendingDelete.title}" will be removed from your notification history.`
            : ""
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setPendingDelete(null)}
              disabled={Boolean(busyId)}
            >
              Keep it
            </Button>
            <Button variant="danger" onClick={handleDelete} disabled={Boolean(busyId)}>
              {busyId ? "Deleting…" : "Yes, delete"}
            </Button>
          </>
        }
      />
    </div>
  );
}
