import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck, ChevronDown, ChevronRight, LogOut, Menu, Moon, Search, Settings, Sun } from "lucide-react";
import Avatar from "./Avatar";
import Dropdown from "./Dropdown";
import { useTheme } from "../context/ThemeContext";
import ConnectionStatus from "./ConnectionStatus";
import { NotificationTypeIcon } from "./NotificationList";
import { useNotifications } from "../context/NotificationContext";
import { formatRelativeTime } from "../utils/formatDate";

const NOTIFICATIONS_PATH = {
  user: "/dashboard/notifications",
  admin: "/admin/notifications",
  staff: "/staff/notifications",
};

const iconButton =
  "relative flex h-10 w-10 items-center justify-center rounded-lg text-body transition hover:bg-slate-100 hover:text-heading focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white";

/**
 * Dashboard header: page title + breadcrumbs, live search filter,
 * notifications dropdown, theme toggle and profile dropdown.
 */
export default function Header({ title, breadcrumbs, profile, onLogout, search, onSearch, onOpenMobile, searchEnabled = false, mobileOpen = false }) {
  const { theme, toggleTheme } = useTheme();
  const { unreadCount, latest, markRead, markAllRead } = useNotifications();
  const [markingAll, setMarkingAll] = useState(false);
  const notificationsPath = NOTIFICATIONS_PATH[profile.userRole] || "/dashboard/notifications";

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open menu"
          aria-expanded={mobileOpen}
          className={`${iconButton} lg:hidden`}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-tight text-heading dark:text-white">
            {title}
          </h1>
          <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs text-body dark:text-slate-400 lg:flex">
            {breadcrumbs.map((crumb, index) => (
              <span key={crumb.label} className="flex items-center gap-1">
                {index > 0 && <ChevronRight className="h-3 w-3" aria-hidden="true" />}
                {crumb.to ? (
                  <Link to={crumb.to} className="transition hover:text-primary">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="font-medium text-heading dark:text-slate-200">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <ConnectionStatus />
          {searchEnabled && (
          <div className="relative hidden lg:block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder="Search tokens, services…"
              aria-label="Search this page"
              className="h-10 w-52 rounded-lg border border-line bg-app-bg pl-9 pr-3 text-sm text-heading placeholder:text-slate-400 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 lg:w-64 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800 dark:focus:ring-indigo-900/40"
            />
          </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className={iconButton}
          >
            {theme === "dark" ? (
              <Sun className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Moon className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <Dropdown
            className="[&>div]:w-80"
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-label={
                  unreadCount > 0
                    ? `Notifications, ${unreadCount} unread`
                    : "Notifications"
                }
                className={iconButton}
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white ring-2 ring-surface dark:ring-slate-900">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>
            )}
          >
            {({ close }) => (
              <div>
                <div className="flex items-center justify-between border-b border-line px-4 py-3 dark:border-slate-800">
                  <p className="text-sm font-semibold text-heading dark:text-white">
                    Notifications
                    {unreadCount > 0 && (
                      <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary dark:bg-indigo-500/15 dark:text-indigo-300">
                        {unreadCount} new
                      </span>
                    )}
                  </p>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={markingAll}
                      onClick={async () => {
                        if (markingAll) return;
                        setMarkingAll(true);
                        try {
                          await markAllRead();
                        } catch {
                          // Bell state stays as-is; page list shows errors.
                        } finally {
                          setMarkingAll(false);
                        }
                      }}
                      className="flex items-center gap-1 text-xs font-semibold text-primary transition hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                    >
                      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {markingAll ? "Marking…" : "Mark all read"}
                    </button>
                  )}
                </div>
                {latest.length === 0 ? (
                  <p className="px-4 py-4 text-sm leading-relaxed text-body dark:text-slate-400">
                    No notifications yet. Token-called, queue and announcement
                    updates will appear here and stay saved.
                  </p>
                ) : (
                  <ul className="max-h-80 divide-y divide-line overflow-y-auto dark:divide-slate-800">
                    {latest.map((notification) => (
                      <li key={notification.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!notification.isRead) {
                              markRead(notification.id).catch(() => {});
                            }
                          }}
                          className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary dark:hover:bg-slate-800/60 ${
                            notification.isRead ? "" : "bg-indigo-50/60 dark:bg-indigo-500/5"
                          }`}
                        >
                          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary dark:bg-indigo-500/15 dark:text-indigo-300">
                            <NotificationTypeIcon type={notification.type} className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className={`truncate text-sm ${notification.isRead ? "font-medium" : "font-bold"} text-heading dark:text-white`}>
                                {notification.title}
                              </span>
                              {!notification.isRead && (
                                <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                              )}
                            </span>
                            <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-body dark:text-slate-400">
                              {notification.message}
                            </span>
                            <span className="mt-1 block text-[11px] text-slate-400 dark:text-slate-500">
                              {formatRelativeTime(notification.createdAt)}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  to={notificationsPath}
                  onClick={close}
                  className="block border-t border-line px-4 py-2.5 text-center text-sm font-semibold text-primary transition hover:bg-indigo-50 dark:border-slate-800 dark:hover:bg-indigo-500/10"
                >
                  View all notifications
                </Link>
              </div>
            )}
          </Dropdown>

          <Dropdown
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-label="Profile menu"
                className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-slate-800"
              >
                <Avatar name={profile.name} size="sm" />
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[120px] truncate text-sm font-semibold leading-tight text-heading dark:text-white">
                    {profile.name}
                  </span>
                  <span className="block text-xs leading-tight text-body dark:text-slate-400">
                    {profile.role}
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </button>
            )}
          >
            {({ close }) => (
              <div className="py-1.5">
                <div className="border-b border-line px-4 pb-3 pt-1.5 dark:border-slate-800">
                  <p className="truncate text-sm font-semibold text-heading dark:text-white">
                    {profile.name}
                  </p>
                  <p className="truncate text-xs text-body dark:text-slate-400">
                    {profile.email}
                  </p>
                  <p className="mt-1 text-xs font-medium text-primary dark:text-indigo-300">
                    {profile.role}
                  </p>
                </div>
                {profile.userRole === "user" && (
                  <Link
                    to="/dashboard/settings"
                    onClick={close}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-heading transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                    Profile &amp; settings
                  </Link>
                )}
                <Link
                  to="/"
                  onClick={close}
                  className="block px-4 py-2 text-sm text-heading transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
                >
                  Back to website
                </Link>
                <div className="my-1.5 border-t border-line dark:border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    close();
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-medium text-danger transition hover:bg-red-50 dark:hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Log out
                </button>
              </div>
            )}
          </Dropdown>
        </div>
      </div>

      {/* Mobile search row — only where the page filters by it */}
      {searchEnabled && (
      <div className="border-t border-line px-4 py-2.5 dark:border-slate-800 lg:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Search tokens, services…"
            aria-label="Search this page"
            className="h-10 w-full rounded-lg border border-line bg-app-bg pl-9 pr-3 text-sm text-heading placeholder:text-slate-400 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800 dark:focus:ring-indigo-900/40"
          />
        </div>
      </div>
      )}
    </header>
  );
}
