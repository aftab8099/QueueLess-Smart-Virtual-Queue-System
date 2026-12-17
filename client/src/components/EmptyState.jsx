import { Inbox } from "lucide-react";

/** Friendly empty state with optional action (e.g. a Button). */
export default function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-[15px] font-semibold text-heading dark:text-white">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-sm leading-relaxed text-body dark:text-slate-400">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
