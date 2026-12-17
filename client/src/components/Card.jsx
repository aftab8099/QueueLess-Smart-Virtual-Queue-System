/**
 * Surface card — white rounded panel with soft shadow and minimal border.
 */
export default function Card({ className = "", children, ...props }) {
  return (
    <section
      className={`rounded-2xl border border-line bg-surface shadow-card dark:border-slate-800 dark:bg-slate-900 ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}

export function CardHeader({ title, description, action }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight text-heading dark:text-white">
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-sm text-body dark:text-slate-400">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
