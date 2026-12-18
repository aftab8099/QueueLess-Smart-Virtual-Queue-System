import { useEffect } from "react";
import { NavLink } from "react-router-dom";
import { ChevronLeft, ChevronRight, LogOut, X } from "lucide-react";
import Logo from "./Logo";
import Avatar from "./Avatar";
import Badge from "./Badge";

/**
 * Dashboard sidebar. Desktop: fixed column that collapses to icons.
 * Mobile: slide-in drawer with backdrop.
 */
export default function Sidebar({
  navItems,
  profile,
  onLogout,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onCloseMobile();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mobileOpen, onCloseMobile]);
  const content = (isMobile) => (
    <div className="flex h-full flex-col">
      <div
        className={`flex h-16 items-center border-b border-line dark:border-slate-800 ${
          collapsed && !isMobile ? "justify-center px-2" : "justify-between px-5"
        }`}
      >
        <Logo compact={collapsed && !isMobile} to="/" />
        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          !collapsed && <Badge tone="indigo">{profile.role}</Badge>
        )}
      </div>

      <nav aria-label="Dashboard" className="ql-scroll flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to + label}
            to={to}
            end={end}
            onClick={onCloseMobile}
            title={collapsed && !isMobile ? label : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                collapsed && !isMobile ? "justify-center px-0" : ""
              } ${
                isActive
                  ? "bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300"
                  : "text-body hover:bg-slate-100 hover:text-heading dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            {(!collapsed || isMobile) && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-line p-3 dark:border-slate-800">
        <div
          className={`flex items-center gap-3 rounded-xl px-2 py-2 ${
            collapsed && !isMobile ? "justify-center px-0" : ""
          }`}
        >
          <Avatar name={profile.name} />
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-heading dark:text-white">
                {profile.name}
              </p>
              <p className="truncate text-xs text-body dark:text-slate-400">
                {profile.email || profile.role}
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onLogout}
          title={collapsed && !isMobile ? "Log out" : undefined}
          className={`mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-body transition hover:bg-red-50 hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-slate-400 dark:hover:bg-red-500/10 dark:hover:text-red-300 ${
            collapsed && !isMobile ? "justify-center px-0" : ""
          }`}
        >
          <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
          {(!collapsed || isMobile) && <span>Log out</span>}
        </button>
        {!isMobile && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-body transition hover:bg-slate-100 hover:text-heading focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {collapsed ? (
              <ChevronRight className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <>
                <ChevronLeft className="h-4.5 w-4.5" aria-hidden="true" />
                Collapse
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 border-r border-line bg-surface transition-[width] duration-200 dark:border-slate-800 dark:bg-slate-900 lg:block ${
          collapsed ? "w-[76px]" : "w-64"
        }`}
      >
        {content(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            aria-label="Close menu"
            onClick={onCloseMobile}
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface shadow-pop dark:bg-slate-900">
            {content(true)}
          </aside>
        </div>
      )}
    </>
  );
}
