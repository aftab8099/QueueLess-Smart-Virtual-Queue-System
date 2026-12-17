import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";

const STYLES = {
  success: {
    icon: CheckCircle2,
    classes:
      "border-green-200 bg-green-50 text-green-800 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-200",
    iconClasses: "text-green-600 dark:text-green-300",
  },
  error: {
    icon: TriangleAlert,
    classes:
      "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
    iconClasses: "text-red-500 dark:text-red-300",
  },
  info: {
    icon: Info,
    classes:
      "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200",
    iconClasses: "text-primary dark:text-indigo-300",
  },
};

/** Fixed toast viewport (Phase 5). Rendered once by ToastProvider. */
export default function ToastViewport({ toasts, onDismiss }) {
  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[70] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:items-end"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style = STYLES[toast.type] || STYLES.info;
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border px-4 py-3 shadow-pop ${style.classes}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconClasses}`} aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm font-medium leading-relaxed">
              {toast.message}
            </p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-md p-0.5 opacity-60 transition hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
