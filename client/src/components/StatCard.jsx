import Card from "./Card";

/** Dashboard statistic card: icon, label, value and a small hint. */
export default function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <Card className="p-5 transition hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-body dark:text-slate-400">{label}</p>
        {Icon && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-primary dark:bg-indigo-500/10 dark:text-indigo-300">
            <Icon className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="mt-2 text-[28px] font-bold leading-none tracking-tight text-heading dark:text-white">
        {value}
      </p>
      {hint && <p className="mt-2 text-[13px] text-body dark:text-slate-400">{hint}</p>}
    </Card>
  );
}
