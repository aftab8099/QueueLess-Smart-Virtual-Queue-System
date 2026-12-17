import Badge from "./Badge";

const STATUS = {
  waiting: { label: "Waiting", tone: "amber" },
  serving: { label: "Now Serving", tone: "indigo" },
  completed: { label: "Completed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "red" },
  skipped: { label: "Skipped", tone: "slate" },
};

/** Status badge for a real token status value from the backend. */
export function TokenStatusBadge({ status, className = "" }) {
  const config = STATUS[status] || { label: status, tone: "slate" };
  return (
    <Badge tone={config.tone} dot className={className}>
      {config.label}
    </Badge>
  );
}

/**
 * Queue progress (Phase 5). The percentage comes from the backend
 * (progressPercent), derived from real queue movement since the
 * token joined — never invented on the client.
 */
export default function QueueProgress({ token }) {
  const percent =
    token.progressPercent === null || token.progressPercent === undefined
      ? null
      : Math.min(100, Math.max(0, token.progressPercent));
  const nowServing =
    token.nowServing && token.nowServing.length
      ? token.nowServing.join(", ")
      : "—";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-body dark:text-slate-400">
          Now serving{" "}
          <span className="font-semibold text-heading dark:text-white">{nowServing}</span>
        </p>
        {token.status === "waiting" && (
          <p className="font-medium text-primary dark:text-indigo-300">
            {token.peopleAhead === 0
              ? "You are next"
              : `${token.peopleAhead} ${token.peopleAhead === 1 ? "person" : "people"} ahead of you`}
          </p>
        )}
        {token.status === "serving" && (
          <p className="font-medium text-primary dark:text-indigo-300">
            Please proceed to your counter
          </p>
        )}
      </div>

      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent === null ? undefined : percent}
        aria-label="Queue progress"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary to-secondary transition-[width] duration-500"
          style={{ width: `${percent === null ? 0 : percent}%` }}
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-body dark:text-slate-400">
        <span>Joined the queue</span>
        {token.status === "waiting" && (
          <span className="font-medium text-heading dark:text-slate-200">
            Estimated wait: {token.estimatedWaitingTime}{" "}
            {token.estimatedWaitingTime === 1 ? "minute" : "minutes"}
          </span>
        )}
        <span>Your turn</span>
      </div>
    </div>
  );
}
