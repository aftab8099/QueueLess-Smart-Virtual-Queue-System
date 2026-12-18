import Badge from "./Badge";
import { formatEstimatedWaitLong } from "../utils/formatWait";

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
 * Now-serving labels from a backend payload. Token payloads carry
 * plain token-number strings; queue-status payloads carry
 * { tokenNumber } objects — accept both, invent neither.
 */
export function nowServingLabel(nowServing) {
  if (!Array.isArray(nowServing) || nowServing.length === 0) return "—";
  const labels = nowServing
    .map((entry) =>
      typeof entry === "string" ? entry : entry && entry.tokenNumber
    )
    .filter(Boolean);
  return labels.length ? labels.join(", ") : "—";
}

const TERMINAL_TEXT = {
  completed: "This token has been served.",
  cancelled: "This token was cancelled.",
  skipped: "This token was skipped. Please join the queue again if you still need service.",
};

/**
 * Queue progress. Every number comes from the backend payload
 * (progressPercent / peopleAhead / estimatedWaitingTime /
 * nowServing) — the client only clamps and formats, it never
 * recomputes position or wait, so pages cannot diverge.
 * A null progressPercent (backend has no basis, e.g. legacy
 * cancelled tokens) hides the bar instead of faking 0%.
 */
export default function QueueProgress({ token }) {
  const rawPercent = Number(token.progressPercent);
  const percent =
    token.progressPercent === null ||
    token.progressPercent === undefined ||
    !Number.isFinite(rawPercent)
      ? null
      : Math.min(100, Math.max(0, rawPercent));
  const peopleAhead =
    token.peopleAhead === null || token.peopleAhead === undefined
      ? null
      : token.peopleAhead;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-body dark:text-slate-400">
          Now serving{" "}
          <span className="font-semibold text-heading dark:text-white">
            {nowServingLabel(token.nowServing)}
          </span>
        </p>
        {token.status === "waiting" && peopleAhead !== null && (
          <p className="font-medium text-primary dark:text-indigo-300">
            {peopleAhead === 0
              ? "You are next"
              : `${peopleAhead} ${peopleAhead === 1 ? "person" : "people"} ahead of you`}
          </p>
        )}
        {token.status === "serving" && (
          <p className="font-semibold text-primary dark:text-indigo-300">
            You are being called — please proceed to your counter
          </p>
        )}
        {TERMINAL_TEXT[token.status] && (
          <p className="font-medium text-body dark:text-slate-400">
            {TERMINAL_TEXT[token.status]}
          </p>
        )}
      </div>

      {percent !== null && (
        <div
          className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Queue progress"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${
              token.status === "completed"
                ? "bg-success"
                : token.status === "cancelled" || token.status === "skipped"
                  ? "bg-slate-400 dark:bg-slate-600"
                  : "bg-gradient-to-r from-primary to-secondary"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-body dark:text-slate-400">
        <span>Joined the queue</span>
        {token.status === "waiting" && (
          <span className="font-medium text-heading dark:text-slate-200">
            Estimated wait: {formatEstimatedWaitLong(token.estimatedWaitingTime)}
          </span>
        )}
        <span>Your turn</span>
      </div>
    </div>
  );
}
